/**
 * POST /admin/uploads/product-images against the real test database (roles are read from the
 * `users` table) with a fake image store, plus the hand-off of the returned url to
 * PATCH /admin/products/:id.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  PRODUCT_IMAGE_UPLOAD,
  UPLOAD_FIELD_NAME,
} from '../../src/constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX, ROUTES } from '../../src/constants/routes.constants.js';
import { ADMIN_PRODUCTS_PATH, useAdminTestContext } from '../helpers/admin-test-context.js';
import type { AdminDetailBody, ErrorBody } from '../helpers/admin-product-payloads.js';
import { PRODUCT_SLUGS } from '../helpers/catalog-fixture-data.js';
import {
  createFakeStorage,
  JPEG_BYTES,
  oversizedJpeg,
  SCRIPT_BYTES,
} from '../helpers/image-fixtures.js';

const UPLOAD_PATH = `${API_PREFIX}${ROUTES.ADMIN_UPLOADS.BASE}${ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES}`;
const JPEG = { filename: 'photo.jpg', contentType: 'image/jpeg' } as const;

interface UploadBody {
  readonly success: true;
  readonly data: { readonly url: string };
}

describe('admin image upload (real database, fake store)', () => {
  const storage = createFakeStorage();
  const context = useAdminTestContext(storage);

  it('answers 401 without a token', async () => {
    const response = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 403 FORBIDDEN for a customer', async () => {
    const customer = await context.registerCustomer();

    const response = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .set('Authorization', `Bearer ${customer.token}`)
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.FORBIDDEN);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED without a file', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .field('note', 'nothing attached');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_FILE_REQUIRED);
  });

  it('answers 413 UPLOAD_TOO_LARGE above the size limit', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach(UPLOAD_FIELD_NAME, oversizedJpeg(), JPEG);

    expect(response.status).toBe(HTTP_STATUS.PAYLOAD_TOO_LARGE);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_TOO_LARGE);
  });

  it('answers 415 UPLOAD_INVALID_TYPE for a script labelled as an image', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach(UPLOAD_FIELD_NAME, SCRIPT_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_INVALID_TYPE);
  });

  it('stores an image and returns a url that PATCH /admin/products/:id accepts', async () => {
    const admin = await context.registerAdmin();
    const auth = `Bearer ${admin.token}`;

    const uploaded = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .set('Authorization', auth)
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(uploaded.status).toBe(HTTP_STATUS.CREATED);
    const { url } = (uploaded.body as UploadBody).data;
    expect(url).toContain(PRODUCT_IMAGE_UPLOAD.FOLDER);

    const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
    const patched = await request(context.testApp.app)
      .patch(`${ADMIN_PRODUCTS_PATH}/${id}`)
      .set('Authorization', auth)
      .send({ images: [{ url, alt: 'Uploaded photo', position: 0 }] });

    expect(patched.status).toBe(HTTP_STATUS.OK);
    expect((patched.body as AdminDetailBody).data.product.images).toMatchObject([
      { url, alt: 'Uploaded photo' },
    ]);
  });
});

describe('admin image upload without storage credentials (real database)', () => {
  const context = useAdminTestContext();

  it('answers 503 STORAGE_NOT_CONFIGURED for a valid image', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(UPLOAD_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach(UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.SERVICE_UNAVAILABLE);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.STORAGE_NOT_CONFIGURED);
  });
});
