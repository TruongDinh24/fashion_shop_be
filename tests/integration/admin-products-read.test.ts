/**
 * GET /admin/products and GET /admin/products/:id against the real test database.
 * The fixture catalog has 4 active, 1 draft and 1 archived product.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { PAGINATION } from '../../src/constants/catalog.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import {
  ADMIN_PRODUCTS_PATH,
  PUBLIC_PRODUCTS_PATH,
  useAdminTestContext,
} from '../helpers/admin-test-context.js';
import type {
  AdminDetailBody,
  AdminListBody,
  ErrorBody,
} from '../helpers/admin-product-payloads.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  COLOR_CODES,
  PRODUCT_SLUGS,
  PRODUCT_SLUGS_EN,
  PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST,
  SPORT_SLUGS,
} from '../helpers/catalog-fixture-data.js';

const FIXTURE_PRODUCT_COUNT = 6;
const NEWEST_FIRST = [
  PRODUCT_SLUGS.ARCHIVED,
  PRODUCT_SLUGS.DRAFT,
  PRODUCT_SLUGS.SOCKS,
  PRODUCT_SLUGS.FOOTBALL_SHORTS,
  PRODUCT_SLUGS.GYM_TEE,
  PRODUCT_SLUGS.RUNNING_SHOE,
];

describe('admin product reads (real database)', () => {
  const context = useAdminTestContext();

  async function adminGet(path: string) {
    const admin = await context.registerAdmin();
    return request(context.testApp.app).get(path).set('Authorization', `Bearer ${admin.token}`);
  }

  async function list(query = ''): Promise<AdminListBody['data']> {
    const response = await adminGet(`${ADMIN_PRODUCTS_PATH}${query}`);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as AdminListBody).data;
  }

  describe('GET /admin/products', () => {
    it('lists every status, newest first, with pagination', async () => {
      const data = await list();

      expect(data.items.map((item) => item.slug)).toEqual(NEWEST_FIRST);
      expect(data.items.map((item) => item.status)).toEqual([
        'archived',
        'draft',
        'active',
        'active',
        'active',
        'active',
      ]);
      expect(data.pagination).toEqual({
        page: PAGINATION.FIRST_PAGE,
        limit: PAGINATION.DEFAULT_LIMIT,
        total: FIXTURE_PRODUCT_COUNT,
        totalPages: 1,
      });
      expect(data.items[0]).toMatchObject({
        brand: { slug: BRAND_SLUGS.AEROFLEX },
        category: { slug: CATEGORY_SLUGS.RUNNING_SHOES },
        basePrice: 888_000,
      });
    });

    it('sorts oldest first', async () => {
      const data = await list('?sort=oldest');

      expect(data.items.map((item) => item.slug)).toEqual([...NEWEST_FIRST].reverse());
    });

    it.each([
      ['archived', 1],
      ['draft', 1],
      ['active', 4],
    ])('filters by status=%s', async (status, expected) => {
      const data = await list(`?status=${status}`);

      expect(data.pagination.total).toBe(expected);
      expect(data.items.every((item) => item.status === status)).toBe(true);
    });

    it('searches names accent-insensitively ("giay" finds "Giày ...")', async () => {
      const data = await list('?q=giay');

      expect(data.items.map((item) => item.slug).sort()).toEqual(
        [PRODUCT_SLUGS.ARCHIVED, PRODUCT_SLUGS.DRAFT, PRODUCT_SLUGS.RUNNING_SHOE].sort(),
      );
    });

    it('also matches the English name and the slug', async () => {
      const byEnglishName = await list(`?q=${encodeURIComponent('gym t-shirt')}`);
      const bySlug = await list(`?q=${PRODUCT_SLUGS.FOOTBALL_SHORTS}`);

      expect(byEnglishName.items.map((item) => item.slug)).toEqual([PRODUCT_SLUGS.GYM_TEE]);
      expect(bySlug.items.map((item) => item.slug)).toEqual([PRODUCT_SLUGS.FOOTBALL_SHORTS]);
    });

    it('treats % and _ in q literally (no wildcard)', async () => {
      const data = await list(`?q=${encodeURIComponent('%')}`);

      expect(data.items).toEqual([]);
      expect(data.pagination.total).toBe(0);
    });

    it('filters by brand and by category (a parent includes its children)', async () => {
      const byBrand = await list(`?brand=${BRAND_SLUGS.STRIDEX}`);
      const byChild = await list(`?category=${CATEGORY_SLUGS.RUNNING_SHOES}`);
      const byParent = await list(`?category=${CATEGORY_SLUGS.SHOES}`);

      expect(byBrand.items.map((item) => item.slug).sort()).toEqual(
        [PRODUCT_SLUGS.GYM_TEE, PRODUCT_SLUGS.FOOTBALL_SHORTS].sort(),
      );
      expect(byChild.pagination.total).toBe(3);
      expect(byParent.items.map((item) => item.slug).sort()).toEqual(
        byChild.items.map((item) => item.slug).sort(),
      );
    });

    it('combines filters', async () => {
      const data = await list(`?status=draft&brand=${BRAND_SLUGS.AEROFLEX}&q=nhap`);

      expect(data.items.map((item) => item.slug)).toEqual([PRODUCT_SLUGS.DRAFT]);
    });

    it('paginates', async () => {
      const data = await list('?limit=2&page=2');

      expect(data.items.map((item) => item.slug)).toEqual(NEWEST_FIRST.slice(2, 4));
      expect(data.pagination).toEqual({
        page: 2,
        limit: 2,
        total: FIXTURE_PRODUCT_COUNT,
        totalPages: 3,
      });
    });

    it('shows names in the requested language, falling back to Vietnamese', async () => {
      const data = await list('?lang=en');

      const bySlug = new Map(data.items.map((item) => [item.slug, item.name]));
      expect(bySlug.get(PRODUCT_SLUGS_EN.GYM_TEE)).toBe('Gym T-Shirt');
      expect(bySlug.get(PRODUCT_SLUGS.SOCKS)).toBe('Tất thể thao');
    });

    it('accepts every sort', async () => {
      for (const sort of ['newest', 'oldest', 'updated', 'name']) {
        const data = await list(`?sort=${sort}`);
        expect(data.pagination.total).toBe(FIXTURE_PRODUCT_COUNT);
      }
    });

    it('rejects bad query parameters with 400', async () => {
      const response = await adminGet(`${ADMIN_PRODUCTS_PATH}?status=deleted&limit=1000`);

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    });

    it('leaves the public list showing active products only', async () => {
      const response = await request(context.testApp.app).get(PUBLIC_PRODUCTS_PATH);

      const slugs = (response.body as AdminListBody).data.items.map((item) => item.slug);
      expect(slugs).toEqual(PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST);
    });
  });

  describe('GET /admin/products/:id', () => {
    async function detail(slug: string): Promise<AdminDetailBody['data']['product']> {
      const id = await context.productIdBySlug(slug);
      const response = await adminGet(`${ADMIN_PRODUCTS_PATH}/${id}`);
      expect(response.status).toBe(HTTP_STATUS.OK);
      return (response.body as AdminDetailBody).data.product;
    }

    it('returns the raw editing view: every translation, variant (with raw price), image, sport', async () => {
      const product = await detail(PRODUCT_SLUGS.RUNNING_SHOE);

      expect(product).toMatchObject({
        status: 'active',
        basePrice: 1_500_000,
        brand: { slug: BRAND_SLUGS.AEROFLEX },
        category: { slug: CATEGORY_SLUGS.RUNNING_SHOES },
        translations: {
          vi: { name: 'Giày chạy bộ Aero 1', slug: PRODUCT_SLUGS.RUNNING_SHOE },
          en: { name: 'Aero 1 Running Shoes', slug: PRODUCT_SLUGS_EN.RUNNING_SHOE },
        },
      });
      expect(product.sports.map((sport) => sport.slug)).toEqual([SPORT_SLUGS.RUNNING]);

      const white = product.variants.find((variant) => variant.colorCode === COLOR_CODES.WHITE);
      const black41 = product.variants.find((variant) => variant.size === '41');
      expect(white).toMatchObject({ price: 1_800_000, effectivePrice: 1_800_000 });
      expect(black41).toMatchObject({ price: null, effectivePrice: 1_500_000, stockQuantity: 5 });
      expect(product.variants).toHaveLength(3);

      // Lowest position first, and the stored alt text comes back untouched (no fallback).
      expect(product.images.map((image) => image.position)).toEqual([0, 1]);
      expect(product.images.map((image) => image.alt)).toEqual(['', 'Mặt bên giày Aero 1']);
    });

    it('returns null for a missing English translation', async () => {
      const product = await detail(PRODUCT_SLUGS.SOCKS);

      expect(product.translations.en).toBeNull();
      expect(product.variants).toEqual([]);
    });

    it('can read a draft and an archived product (the public API cannot)', async () => {
      expect((await detail(PRODUCT_SLUGS.DRAFT)).status).toBe('draft');
      expect((await detail(PRODUCT_SLUGS.ARCHIVED)).status).toBe('archived');

      const publicDetail = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${PRODUCT_SLUGS.DRAFT}`,
      );
      expect(publicDetail.status).toBe(HTTP_STATUS.NOT_FOUND);
    });

    it('answers 404 PRODUCT_NOT_FOUND for an unknown id', async () => {
      const response = await adminGet(
        `${ADMIN_PRODUCTS_PATH}/99999999-9999-4999-8999-999999999999`,
      );

      expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.PRODUCT_NOT_FOUND);
    });

    it('answers 400 for an id that is not a uuid', async () => {
      const response = await adminGet(`${ADMIN_PRODUCTS_PATH}/${PRODUCT_SLUGS.GYM_TEE}`);

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    });
  });
});
