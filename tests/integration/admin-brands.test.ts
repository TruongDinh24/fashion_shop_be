/** Admin brand CRUD on the real test database (see TEST_DATABASE_URL in .env). */
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { BRAND_SLUGS, PRODUCT_SLUGS } from '../helpers/catalog-fixtures.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  ADMIN_PATHS,
  adminClient,
  PUBLIC_PATHS,
  UNKNOWN_ID,
  type BrandJson,
  type ErrorBody,
  type FiltersBody,
  type ItemBody,
  type ListBody,
  type ProductListBody,
} from '../helpers/admin-catalog-api.js';
import request from 'supertest';

type BrandItem = ItemBody<'brand', BrandJson>;

/** Products of any status per fixture brand (see catalog-fixture-data.ts). */
const AEROFLEX_PRODUCTS = 4;
const STRIDEX_PRODUCTS = 2;

describe('admin brands (real database)', () => {
  const context = useAdminTestContext();

  async function admin() {
    const user = await context.registerAdmin();
    return adminClient(context.testApp.app, user.token);
  }

  async function brandIdBySlug(slug: string): Promise<string> {
    const result = await context.testApp.pool.query<{ id: string }>(
      'SELECT id FROM brands WHERE slug = $1',
      [slug],
    );
    return result.rows[0]?.id ?? '';
  }

  it('lists every brand by name with its product count', async () => {
    const api = await admin();

    const response = await api.get(ADMIN_PATHS.BRANDS);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const items = (response.body as ListBody<BrandJson>).data.items;
    expect(items.map((brand) => [brand.slug, brand.productCount])).toEqual([
      [BRAND_SLUGS.AEROFLEX, AEROFLEX_PRODUCTS],
      [BRAND_SLUGS.STRIDEX, STRIDEX_PRODUCTS],
    ]);
  });

  it('gets one brand, 404s an unknown id and 400s a malformed one', async () => {
    const api = await admin();
    const id = await brandIdBySlug(BRAND_SLUGS.STRIDEX);

    const found = await api.get(`${ADMIN_PATHS.BRANDS}/${id}`);
    const missing = await api.get(`${ADMIN_PATHS.BRANDS}/${UNKNOWN_ID}`);
    const malformed = await api.get(`${ADMIN_PATHS.BRANDS}/not-a-uuid`);

    expect(found.status).toBe(HTTP_STATUS.OK);
    expect((found.body as BrandItem).data.brand.slug).toBe(BRAND_SLUGS.STRIDEX);
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect((missing.body as ErrorBody).error.code).toBe(ERROR_CODES.BRAND_NOT_FOUND);
    expect(malformed.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('creates a brand and derives an unaccented slug from its name', async () => {
    const api = await admin();

    const response = await api.post(ADMIN_PATHS.BRANDS, { name: 'Đồ Thể Thao Việt' });

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    const brand = (response.body as BrandItem).data.brand;
    expect(brand.name).toBe('Đồ Thể Thao Việt');
    expect(brand.slug).toBe('do-the-thao-viet');
    expect(brand.productCount).toBe(0);
  });

  it('adds -2, -3 to a derived slug that is taken (distinct names, same slug)', async () => {
    const api = await admin();

    const first = await api.post(ADMIN_PATHS.BRANDS, { name: 'Nike' });
    const second = await api.post(ADMIN_PATHS.BRANDS, { name: 'Nike!' });
    const third = await api.post(ADMIN_PATHS.BRANDS, { name: 'NIKE.' });

    expect((first.body as BrandItem).data.brand.slug).toBe('nike');
    expect((second.body as BrandItem).data.brand.slug).toBe('nike-2');
    expect((third.body as BrandItem).data.brand.slug).toBe('nike-3');
  });

  it('answers 409 BRAND_SLUG_TAKEN for an explicit slug that is taken', async () => {
    const api = await admin();

    const response = await api.post(ADMIN_PATHS.BRANDS, {
      name: 'Another',
      slug: BRAND_SLUGS.AEROFLEX,
    });

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.BRAND_SLUG_TAKEN);
  });

  it('rejects a body with an unknown key and a name that has no letters', async () => {
    const api = await admin();

    const unknownKey = await api.post(ADMIN_PATHS.BRANDS, { name: 'Nike', id: UNKNOWN_ID });
    const noLetters = await api.post(ADMIN_PATHS.BRANDS, { name: '***' });

    expect(unknownKey.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(noLetters.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('keeps the slug when only the name changes, and changes it when asked', async () => {
    const api = await admin();
    const id = await brandIdBySlug(BRAND_SLUGS.STRIDEX);

    const renamed = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, { name: 'Stridex Pro' });
    const reslugged = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, { slug: 'stridex-pro' });

    expect((renamed.body as BrandItem).data.brand).toMatchObject({
      name: 'Stridex Pro',
      slug: BRAND_SLUGS.STRIDEX,
    });
    expect((reslugged.body as BrandItem).data.brand).toMatchObject({
      name: 'Stridex Pro',
      slug: 'stridex-pro',
    });
  });

  it('answers 409 when a PATCH takes another brand slug, 404 for an unknown id, 400 when empty', async () => {
    const api = await admin();
    const id = await brandIdBySlug(BRAND_SLUGS.STRIDEX);

    const taken = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, { slug: BRAND_SLUGS.AEROFLEX });
    const missing = await api.patch(`${ADMIN_PATHS.BRANDS}/${UNKNOWN_ID}`, { name: 'x' });
    const empty = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, {});

    expect(taken.status).toBe(HTTP_STATUS.CONFLICT);
    expect((taken.body as ErrorBody).error.code).toBe(ERROR_CODES.BRAND_SLUG_TAKEN);
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(empty.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('deletes an unused brand with 204 and then 404s it', async () => {
    const api = await admin();
    const created = await api.post(ADMIN_PATHS.BRANDS, { name: 'Temporary' });
    const id = (created.body as BrandItem).data.brand.id;

    const removed = await api.delete(`${ADMIN_PATHS.BRANDS}/${id}`);
    const again = await api.get(`${ADMIN_PATHS.BRANDS}/${id}`);

    expect(removed.status).toBe(HTTP_STATUS.NO_CONTENT);
    expect(removed.text).toBe('');
    expect(again.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('refuses to delete a brand that products use: 409 BRAND_IN_USE with the count', async () => {
    const api = await admin();
    const id = await brandIdBySlug(BRAND_SLUGS.AEROFLEX);

    const response = await api.delete(`${ADMIN_PATHS.BRANDS}/${id}`);

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    const error = (response.body as ErrorBody).error;
    expect(error.code).toBe(ERROR_CODES.BRAND_IN_USE);
    expect(error.details?.[0]?.path).toBe('products');
    expect(error.details?.[0]?.message).toContain(String(AEROFLEX_PRODUCTS));
    const still = await api.get(`${ADMIN_PATHS.BRANDS}/${id}`);
    expect(still.status).toBe(HTTP_STATUS.OK);
  });

  it('404s deleting an unknown brand', async () => {
    const api = await admin();

    const response = await api.delete(`${ADMIN_PATHS.BRANDS}/${UNKNOWN_ID}`);

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('shows a renamed brand in the public filters and honours its new slug in ?brand=', async () => {
    const api = await admin();
    const id = await brandIdBySlug(BRAND_SLUGS.AEROFLEX);

    await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, {
      name: 'Aeroflex Elite',
      slug: 'aeroflex-elite',
    });

    const filters = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);
    const byBrand = await request(context.testApp.app).get(
      `${PUBLIC_PATHS.PRODUCTS}?brand=aeroflex-elite`,
    );
    const oldSlug = await request(context.testApp.app).get(
      `${PUBLIC_PATHS.PRODUCTS}?brand=${BRAND_SLUGS.AEROFLEX}`,
    );

    expect((filters.body as FiltersBody).data.brands).toContainEqual({
      name: 'Aeroflex Elite',
      slug: 'aeroflex-elite',
    });
    const slugs = (byBrand.body as ProductListBody).data.items.map((item) => item.slug);
    expect(slugs).toContain(PRODUCT_SLUGS.RUNNING_SHOE);
    expect((oldSlug.body as ProductListBody).data.pagination.total).toBe(0);
  });
});
