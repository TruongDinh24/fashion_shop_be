/**
 * HTTP-level tests of the upload route without a database: the real multer pipeline, auth
 * middleware and error handler, with a fake role lookup and a fake image store.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  PRODUCT_IMAGE_UPLOAD,
  UPLOAD_FIELD_NAME,
} from '../../../src/constants/admin-uploads.constants.js';
import type { UserRole } from '../../../src/constants/auth.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { API_PREFIX, ROUTES } from '../../../src/constants/routes.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import { errorHandlerMiddleware } from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { createAdminUploadsService } from '../../../src/modules/admin-uploads/admin-uploads.service.js';
import { createAdminUploadsRouter } from '../../../src/modules/admin-uploads/admin-uploads.routes.js';
import { createTokenService } from '../../../src/modules/auth/token.js';
import {
  createFakeStorage,
  IMAGE_FIXTURES,
  JPEG_BYTES,
  oversizedJpeg,
  SCRIPT_BYTES,
  type FakeStorage,
} from '../../helpers/image-fixtures.js';
import { buildTestConfig, TEST_JWT_SECRET } from '../../helpers/test-app.js';

const ADMIN_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d0001';
const CUSTOMER_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d0002';
const DELETED_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d0003';
const UPLOAD_PATH = `${API_PREFIX}${ROUTES.ADMIN_UPLOADS.BASE}${ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES}`;

const tokens = createTokenService({ secret: TEST_JWT_SECRET, expiresIn: '1h' });
const roles = new Map<string, UserRole>([
  [ADMIN_ID, 'admin'],
  [CUSTOMER_ID, 'customer'],
]);
const users = {
  findById: (id: string) => {
    const role = roles.get(id);
    return Promise.resolve(role === undefined ? undefined : { role });
  },
};

function buildApp(storage: FakeStorage): Express {
  const app = express();
  app.use(requestIdMiddleware());
  app.use(
    `${API_PREFIX}${ROUTES.ADMIN_UPLOADS.BASE}`,
    createAdminUploadsRouter({
      service: createAdminUploadsService({ storage }),
      tokens,
      users,
    }),
  );
  app.use(errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: false }));
  return app;
}

async function bearer(userId: string, role: UserRole): Promise<string> {
  return `Bearer ${await tokens.sign({ userId, role })}`;
}

describe('POST /admin/uploads/product-images', () => {
  it.each(IMAGE_FIXTURES)(
    'stores a %s and answers 201 with its url',
    async (mimeType, bytes, filename) => {
      const storage = createFakeStorage();

      const response = await request(buildApp(storage))
        .post(UPLOAD_PATH)
        .set('Authorization', await bearer(ADMIN_ID, 'admin'))
        .attach(UPLOAD_FIELD_NAME, bytes, { filename, contentType: mimeType });

      expect(response.status).toBe(HTTP_STATUS.CREATED);
      expect(response.body).toMatchObject({
        success: true,
        data: { url: expect.stringContaining(PRODUCT_IMAGE_UPLOAD.FOLDER) as string },
        meta: { requestId: expect.any(String) as string },
      });
      expect(storage.calls).toHaveLength(1);
      expect(storage.calls[0]?.options.mimeType).toBe(mimeType);
    },
  );

  it('never uses the client file name as the stored name', async () => {
    const storage = createFakeStorage();

    await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, {
        filename: '../../etc/passwd.jpg',
        contentType: 'image/jpeg',
      });

    const publicId = storage.calls[0]?.options.publicId ?? '';
    expect(publicId).toMatch(/^[0-9a-f-]{36}$/);
    expect(publicId).not.toContain('passwd');
  });

  it('answers 401 without a token and stores nothing', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 403 for a customer and stores nothing', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(CUSTOMER_ID, 'customer'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 403 when the token claims admin but the database role is customer', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(CUSTOMER_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
  });

  it('answers 401 for a token whose user no longer exists', async () => {
    const response = await request(buildApp(createFakeStorage()))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(DELETED_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED for a multipart request without a file', async () => {
    const response = await request(buildApp(createFakeStorage()))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .field('alt', 'no file here');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_FILE_REQUIRED } });
  });

  it('answers 400 UPLOAD_FILE_REQUIRED for a JSON request', async () => {
    const response = await request(buildApp(createFakeStorage()))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .send({ url: 'https://example.com/a.jpg' });

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_FILE_REQUIRED } });
  });

  it('answers 400 when the file is sent under another field name', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach('photo', JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 400 when more than one file is sent', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' })
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'b.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 413 UPLOAD_TOO_LARGE above the size limit', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, oversizedJpeg(), {
        filename: 'big.jpg',
        contentType: 'image/jpeg',
      });

    expect(response.status).toBe(HTTP_STATUS.PAYLOAD_TOO_LARGE);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_TOO_LARGE } });
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 415 UPLOAD_INVALID_TYPE for a type outside the whitelist', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.gif', contentType: 'image/gif' });

    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_INVALID_TYPE } });
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 415 for a script that claims to be a JPEG', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(UPLOAD_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, SCRIPT_BYTES, { filename: 'a.jpg', contentType: 'image/jpeg' });

    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_INVALID_TYPE } });
    expect(storage.calls).toHaveLength(0);
  });
});
