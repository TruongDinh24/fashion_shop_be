/**
 * POST /admin/products against the real test database (see TEST_DATABASE_URL in .env).
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import {
  ADMIN_PRODUCTS_PATH,
  PUBLIC_PRODUCTS_PATH,
  useAdminTestContext,
} from '../helpers/admin-test-context.js';
import {
  NEW_PRODUCT,
  validCreatePayload,
  type AdminDetailBody,
  type ErrorBody,
} from '../helpers/admin-product-payloads.js';
import {
  BRAND_SLUGS,
  COLOR_CODES,
  PRODUCT_SLUGS,
  SPORT_SLUGS,
} from '../helpers/catalog-fixture-data.js';

const FIXTURE_PRODUCT_COUNT = 6;
const FIXTURE_TRANSLATION_COUNT = 11;

describe('POST /admin/products (real database)', () => {
  const context = useAdminTestContext();

  async function post(payload: object) {
    const admin = await context.registerAdmin();
    return request(context.testApp.app)
      .post(ADMIN_PRODUCTS_PATH)
      .set('Authorization', `Bearer ${admin.token}`)
      .send(payload);
  }

  async function countRows(table: string): Promise<number> {
    const result = await context.testApp.pool.query<{ count: string }>(
      `SELECT count(*) FROM ${table}`,
    );
    return Number(result.rows[0]?.count);
  }

  async function expectNothingWritten(): Promise<void> {
    expect(await countRows('products')).toBe(FIXTURE_PRODUCT_COUNT);
    expect(await countRows('product_translations')).toBe(FIXTURE_TRANSLATION_COUNT);
    const leaked = await context.testApp.pool.query(
      'SELECT 1 FROM product_variants WHERE sku = $1',
      [NEW_PRODUCT.SKU_BLACK],
    );
    expect(leaked.rowCount).toBe(0);
  }

  it('creates a product with translations, sports, variants and images in one request', async () => {
    const response = await post(validCreatePayload());

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    const { product } = (response.body as AdminDetailBody).data;
    expect(product).toMatchObject({
      status: 'draft',
      gender: 'men',
      currency: 'VND',
      basePrice: NEW_PRODUCT.BASE_PRICE,
      brand: { slug: BRAND_SLUGS.AEROFLEX },
      translations: {
        vi: { name: NEW_PRODUCT.VI_NAME, slug: NEW_PRODUCT.VI_SLUG },
        en: { name: NEW_PRODUCT.EN_NAME, slug: NEW_PRODUCT.EN_SLUG },
      },
    });
    expect(product.sports.map((sport) => sport.slug).sort()).toEqual(
      [SPORT_SLUGS.FOOTBALL, SPORT_SLUGS.RUNNING].sort(),
    );

    const black = product.variants.find((variant) => variant.sku === NEW_PRODUCT.SKU_BLACK);
    const white = product.variants.find((variant) => variant.sku === NEW_PRODUCT.SKU_WHITE);
    expect(black).toMatchObject({
      colorCode: COLOR_CODES.BLACK,
      price: null,
      effectivePrice: NEW_PRODUCT.BASE_PRICE,
      stockQuantity: 5,
    });
    expect(white).toMatchObject({
      price: NEW_PRODUCT.WHITE_PRICE,
      effectivePrice: NEW_PRODUCT.WHITE_PRICE,
    });

    expect(product.images.map((image) => image.position)).toEqual([0, 1]);
    expect(product.images[0]).toMatchObject({ alt: 'Mặt trước', variantId: null });
    expect(product.images[1]).toMatchObject({
      url: 'products/aero-9/2.jpg',
      variantSku: NEW_PRODUCT.SKU_WHITE,
      variantId: white?.id,
    });
  });

  it('is readable straight away with GET /admin/products/:id', async () => {
    const created = await post(validCreatePayload());
    const { id } = (created.body as AdminDetailBody).data.product;
    const admin = await context.registerAdmin('second-admin@example.com');

    const response = await request(context.testApp.app)
      .get(`${ADMIN_PRODUCTS_PATH}/${id}`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect((response.body as AdminDetailBody).data.product.id).toBe(id);
  });

  it('creates a minimal product (default draft, no variants, no images)', async () => {
    const response = await post(
      validCreatePayload({
        translations: { vi: { name: 'Tất chạy bộ' } },
        sports: [],
        variants: [],
        images: [],
      }),
    );

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    const { product } = (response.body as AdminDetailBody).data;
    expect(product.translations).toMatchObject({
      vi: { slug: 'tat-chay-bo', description: '' },
      en: null,
    });
    expect(product.variants).toEqual([]);
    expect(product.images).toEqual([]);
  });

  it('keeps an explicit slug as given', async () => {
    const response = await post(
      validCreatePayload({ translations: { vi: { name: 'Tên bất kỳ', slug: 'slug-tu-chon' } } }),
    );

    expect((response.body as AdminDetailBody).data.product.translations.vi.slug).toBe(
      'slug-tu-chon',
    );
  });

  it('suffixes an auto-generated slug that is already taken (-2, -3)', async () => {
    const first = await post(validCreatePayload({ variants: [], images: [] }));
    const second = await post(validCreatePayload({ variants: [], images: [] }));
    const third = await post(validCreatePayload({ variants: [], images: [] }));

    const viSlugs = [first, second, third].map(
      (response) => (response.body as AdminDetailBody).data.product.translations.vi.slug,
    );
    expect(viSlugs).toEqual([
      NEW_PRODUCT.VI_SLUG,
      `${NEW_PRODUCT.VI_SLUG}-2`,
      `${NEW_PRODUCT.VI_SLUG}-3`,
    ]);
  });

  describe('visibility', () => {
    it('keeps a draft out of the public API', async () => {
      const response = await post(validCreatePayload());
      expect(response.status).toBe(HTTP_STATUS.CREATED);

      const list = await request(context.testApp.app).get(PUBLIC_PRODUCTS_PATH);
      const detail = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${NEW_PRODUCT.VI_SLUG}`,
      );

      expect(JSON.stringify(list.body)).not.toContain(NEW_PRODUCT.VI_SLUG);
      expect(detail.status).toBe(HTTP_STATUS.NOT_FOUND);
    });

    it('publishes an active product through the public API', async () => {
      await post(validCreatePayload({ status: 'active' }));

      const detail = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${NEW_PRODUCT.VI_SLUG}`,
      );

      expect(detail.status).toBe(HTTP_STATUS.OK);
      const body = detail.body as {
        data: { product: { name: string; variants: readonly object[] } };
      };
      expect(body.data.product.name).toBe(NEW_PRODUCT.VI_NAME);
      expect(body.data.product.variants).toHaveLength(2);
    });
  });

  describe('conflicts (409)', () => {
    it('rejects an explicit slug that another product already uses in that language', async () => {
      const response = await post(
        validCreatePayload({
          translations: { vi: { name: 'Áo khác', slug: PRODUCT_SLUGS.GYM_TEE } },
        }),
      );

      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.PRODUCT_SLUG_TAKEN);
    });

    it('rejects a sku that another variant already uses and writes nothing', async () => {
      const takenSku = `${PRODUCT_SLUGS.RUNNING_SHOE}-41-${COLOR_CODES.BLACK}`;
      const response = await post(
        validCreatePayload({
          variants: [
            { sku: NEW_PRODUCT.SKU_BLACK, size: '42', color: COLOR_CODES.BLACK },
            { sku: takenSku, size: '43', color: COLOR_CODES.WHITE },
          ],
          images: [],
        }),
      );

      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.SKU_ALREADY_EXISTS);
      await expectNothingWritten();
    });
  });

  describe('unknown references (422)', () => {
    it('lists every unknown brand, category, sport and color', async () => {
      const response = await post(
        validCreatePayload({
          brand: 'khong-co',
          category: 'khong-co',
          sports: [SPORT_SLUGS.RUNNING, 'khong-co'],
          variants: [
            { sku: 'A-1', size: '42', color: COLOR_CODES.BLACK },
            { sku: 'A-2', size: '43', color: 'neon' },
          ],
          images: [],
        }),
      );

      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      const { error } = response.body as ErrorBody;
      expect(error.code).toBe(ERROR_CODES.UNPROCESSABLE_ENTITY);
      expect(error.details?.map((detail) => detail.path).sort()).toEqual(
        ['brand', 'category', 'sports.1', 'variants.1.color'].sort(),
      );
      await expectNothingWritten();
    });

    it('rejects an image that points at a variant sku the product does not have', async () => {
      const response = await post(
        validCreatePayload({
          images: [{ url: 'products/x/1.jpg', variantSku: 'KHONG-CO-SKU' }],
        }),
      );

      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      expect((response.body as ErrorBody).error.details?.[0]?.path).toBe('images.0.variantSku');
      await expectNothingWritten();
    });
  });

  describe('validation (400)', () => {
    it.each([
      ['an empty body', {}],
      ['a client-sent id', { ...validCreatePayload(), id: '11111111-1111-4111-8111-111111111111' }],
      ['a client-sent createdAt', { ...validCreatePayload(), createdAt: '2026-01-01T00:00:00Z' }],
      [
        'a missing Vietnamese translation',
        { ...validCreatePayload(), translations: { en: { name: 'Only English' } } },
      ],
      ['a negative price', { ...validCreatePayload(), basePrice: -1 }],
      [
        'a script-like image url',
        { ...validCreatePayload(), images: [{ url: 'javascript:alert(1)' }] },
      ],
    ])('rejects %s', async (_label, body) => {
      const response = await post(body);

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    });

    it('rejects malformed JSON', async () => {
      const admin = await context.registerAdmin();

      const response = await request(context.testApp.app)
        .post(ADMIN_PRODUCTS_PATH)
        .set('Authorization', `Bearer ${admin.token}`)
        .set('Content-Type', 'application/json')
        .send('{ not json');

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.INVALID_JSON);
    });
  });
});
