/**
 * HTTP-level tests of POST /admin/uploads/product-images/batch without a database: the real
 * multer pipeline, auth middleware and error handler, with a fake role lookup and image store.
 */
import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  BATCH_IMAGE_UPLOAD,
  BATCH_UPLOAD_FIELD_NAME,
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
import { createAdminUploadsRouter } from '../../../src/modules/admin-uploads/admin-uploads.routes.js';
import { createAdminUploadsService } from '../../../src/modules/admin-uploads/admin-uploads.service.js';
import { createTokenService } from '../../../src/modules/auth/token.js';
import {
  createFakeStorage,
  JPEG_BYTES,
  oversizedJpeg,
  PNG_BYTES,
  SCRIPT_BYTES,
  WEBP_BYTES,
  type FakeStorage,
} from '../../helpers/image-fixtures.js';
import { buildTestConfig, TEST_JWT_SECRET } from '../../helpers/test-app.js';

const ADMIN_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d0001';
const CUSTOMER_ID = '7f1f6a0e-4c6e-4f55-9a5b-0f5d2c9d0002';
const BATCH_PATH = `${API_PREFIX}${ROUTES.ADMIN_UPLOADS.BASE}${ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES_BATCH}`;
const SINGLE_PATH = `${API_PREFIX}${ROUTES.ADMIN_UPLOADS.BASE}${ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES}`;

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
    createAdminUploadsRouter({ service: createAdminUploadsService({ storage }), tokens, users }),
  );
  app.use(errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: false }));
  return app;
}

async function bearer(userId: string, role: UserRole): Promise<string> {
  return `Bearer ${await tokens.sign({ userId, role })}`;
}

const JPEG = { filename: 'a.jpg', contentType: 'image/jpeg' } as const;
const PNG = { filename: 'b.png', contentType: 'image/png' } as const;
const WEBP = { filename: 'c.webp', contentType: 'image/webp' } as const;

/** Attaches `count` small JPEGs to the request, all in the batch field. */
function withJpegs(base: request.Test, count: number): request.Test {
  return Array.from({ length: count }).reduce<request.Test>(
    (req) => req.attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG),
    base,
  );
}

interface BatchBody {
  readonly data: { readonly urls: readonly string[] };
}

describe('POST /admin/uploads/product-images/batch', () => {
  it('stores several images and answers 201 with the urls in upload order', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, PNG_BYTES, PNG)
      .attach(BATCH_UPLOAD_FIELD_NAME, WEBP_BYTES, WEBP);

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    expect(response.body).toMatchObject({
      success: true,
      meta: { requestId: expect.any(String) as string },
    });
    const { urls } = (response.body as BatchBody).data;
    expect(urls).toHaveLength(3);
    const idsByCall = storage.calls.map((call) => call.options.publicId);
    expect(urls.map((url) => url.split('/').pop())).toEqual(idsByCall);
    expect(storage.calls.map((call) => call.options.mimeType)).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
  });

  it('accepts exactly MAX_FILES images', async () => {
    const storage = createFakeStorage();
    const base = request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'));

    const response = await withJpegs(base, BATCH_IMAGE_UPLOAD.MAX_FILES);

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    expect((response.body as BatchBody).data.urls).toHaveLength(BATCH_IMAGE_UPLOAD.MAX_FILES);
  });

  it('answers 401 without a token and stores nothing', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 403 for a customer and stores nothing', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(CUSTOMER_ID, 'customer'))
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED for a multipart request without files', async () => {
    const response = await request(buildApp(createFakeStorage()))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .field('note', 'nothing attached');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_FILE_REQUIRED } });
  });

  it('answers 400 UPLOAD_FILE_REQUIRED for a JSON request', async () => {
    const response = await request(buildApp(createFakeStorage()))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .send({ urls: [] });

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_FILE_REQUIRED } });
  });

  it('answers 400 UPLOAD_FILE_REQUIRED when a file arrives under another field name', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_FILE_REQUIRED } });
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 400 UPLOAD_TOO_MANY_FILES above MAX_FILES and stores nothing', async () => {
    const storage = createFakeStorage();
    const base = request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'));

    const response = await withJpegs(base, BATCH_IMAGE_UPLOAD.MAX_FILES + 1);

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_TOO_MANY_FILES } });
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 413 UPLOAD_TOO_LARGE when one file is over the size limit', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, oversizedJpeg(), { ...JPEG, filename: 'big.jpg' });

    expect(response.status).toBe(HTTP_STATUS.PAYLOAD_TOO_LARGE);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_TOO_LARGE } });
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 415 UPLOAD_INVALID_TYPE for a type outside the whitelist and stores nothing', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, { filename: 'a.gif', contentType: 'image/gif' });

    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.UPLOAD_INVALID_TYPE } });
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 415 for a script labelled as an image and stores nothing, even the valid ones', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, SCRIPT_BYTES, { ...JPEG, filename: 'evil.jpg' });

    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 503 STORAGE_UPLOAD_FAILED and removes what was stored when an upload fails', async () => {
    const storage = createFakeStorage({ failPutAt: [1] });

    const response = await request(buildApp(storage))
      .post(BATCH_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, PNG_BYTES, PNG);

    expect(response.status).toBe(HTTP_STATUS.SERVICE_UNAVAILABLE);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.STORAGE_UPLOAD_FAILED } });
    expect(storage.removed).toHaveLength(1);
    expect(storage.removed[0]?.folder).toBe(PRODUCT_IMAGE_UPLOAD.FOLDER);
  });

  it('leaves the single-file endpoint unchanged', async () => {
    const storage = createFakeStorage();

    const response = await request(buildApp(storage))
      .post(SINGLE_PATH)
      .set('Authorization', await bearer(ADMIN_ID, 'admin'))
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    expect(response.body).toMatchObject({ data: { url: expect.any(String) as string } });
  });
});
