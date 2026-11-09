/**
 * POST /admin/uploads/product-images/batch against the real test database (roles are read from
 * the `users` table) with a fake image store, plus the hand-off of the returned urls, in
 * order, to PATCH /admin/products/:id.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  BATCH_IMAGE_UPLOAD,
  BATCH_UPLOAD_FIELD_NAME,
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
  PNG_BYTES,
  SCRIPT_BYTES,
  WEBP_BYTES,
} from '../helpers/image-fixtures.js';

const BATCH_PATH = `${API_PREFIX}${ROUTES.ADMIN_UPLOADS.BASE}${ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES_BATCH}`;
const JPEG = { filename: 'a.jpg', contentType: 'image/jpeg' } as const;
const PNG = { filename: 'b.png', contentType: 'image/png' } as const;
const WEBP = { filename: 'c.webp', contentType: 'image/webp' } as const;

interface BatchBody {
  readonly success: true;
  readonly data: { readonly urls: readonly string[] };
}

describe('admin batch image upload (real database, fake store)', () => {
  const storage = createFakeStorage();
  const context = useAdminTestContext(storage);

  it('answers 401 without a token', async () => {
    const response = await request(context.testApp.app)
      .post(BATCH_PATH)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 403 FORBIDDEN for a customer', async () => {
    const customer = await context.registerCustomer();

    const response = await request(context.testApp.app)
      .post(BATCH_PATH)
      .set('Authorization', `Bearer ${customer.token}`)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG);

    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.FORBIDDEN);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED without files', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(BATCH_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .field('note', 'nothing attached');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_FILE_REQUIRED);
  });

  it('answers 400 UPLOAD_TOO_MANY_FILES above the batch limit', async () => {
    const admin = await context.registerAdmin();
    const base = request(context.testApp.app)
      .post(BATCH_PATH)
      .set('Authorization', `Bearer ${admin.token}`);
    const tooMany = Array.from({ length: BATCH_IMAGE_UPLOAD.MAX_FILES + 1 }).reduce<request.Test>(
      (req) => req.attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG),
      base,
    );

    const response = await tooMany;

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_TOO_MANY_FILES);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 413 UPLOAD_TOO_LARGE when one file is over the size limit', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(BATCH_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, oversizedJpeg(), { ...JPEG, filename: 'big.jpg' });

    expect(response.status).toBe(HTTP_STATUS.PAYLOAD_TOO_LARGE);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_TOO_LARGE);
    expect(storage.calls).toHaveLength(0);
  });

  it('answers 415 UPLOAD_INVALID_TYPE for a script labelled as an image and stores nothing', async () => {
    const admin = await context.registerAdmin();

    const response = await request(context.testApp.app)
      .post(BATCH_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, SCRIPT_BYTES, { ...JPEG, filename: 'evil.jpg' });

    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.UPLOAD_INVALID_TYPE);
    expect(storage.calls).toHaveLength(0);
  });

  it('stores the images and returns ordered urls that PATCH /admin/products/:id accepts', async () => {
    const admin = await context.registerAdmin();
    const auth = `Bearer ${admin.token}`;

    const uploaded = await request(context.testApp.app)
      .post(BATCH_PATH)
      .set('Authorization', auth)
      .attach(BATCH_UPLOAD_FIELD_NAME, JPEG_BYTES, JPEG)
      .attach(BATCH_UPLOAD_FIELD_NAME, PNG_BYTES, PNG)
      .attach(BATCH_UPLOAD_FIELD_NAME, WEBP_BYTES, WEBP);

    expect(uploaded.status).toBe(HTTP_STATUS.CREATED);
    const { urls } = (uploaded.body as BatchBody).data;
    expect(urls).toHaveLength(3);
    expect(new Set(urls).size).toBe(3);

    const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
    const patched = await request(context.testApp.app)
      .patch(`${ADMIN_PRODUCTS_PATH}/${id}`)
      .set('Authorization', auth)
      .send({ images: urls.map((url, position) => ({ url, alt: `Photo ${String(position)}` })) });

    expect(patched.status).toBe(HTTP_STATUS.OK);
    expect((patched.body as AdminDetailBody).data.product.images.map((image) => image.url)).toEqual(
      urls,
    );
  });
});
