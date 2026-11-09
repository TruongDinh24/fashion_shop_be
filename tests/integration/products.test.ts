/**
 * Product catalog endpoints against the real test database (see TEST_DATABASE_URL in .env).
 * The test database must exist and allow `CREATE EXTENSION unaccent`; migrations run in beforeAll.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { PAGINATION } from '../../src/constants/catalog.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { pingDatabase } from '../../src/db/health.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  insertCatalogFixtures,
  PRODUCT_SLUGS,
  PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST,
  SPORT_SLUGS,
  truncateCatalog,
} from '../helpers/catalog-fixtures.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const PRODUCTS_PATH = `${API_PREFIX}/products`;

interface ListItem {
  readonly slug: string;
  readonly name: string;
  readonly brand: { readonly slug: string };
  readonly category: { readonly slug: string };
  readonly thumbnailUrl: string | null;
  readonly priceMin: number;
  readonly priceMax: number;
}

interface ListBody {
  readonly success: boolean;
  readonly data: {
    readonly items: readonly ListItem[];
    readonly pagination: {
      readonly page: number;
      readonly limit: number;
      readonly total: number;
      readonly totalPages: number;
    };
  };
  readonly meta: { readonly requestId: string };
}

interface DetailBody {
  readonly success: boolean;
  readonly data: {
    readonly product: ListItem & {
      readonly description: string;
      readonly basePrice: number;
      readonly variants: readonly {
        readonly size: string;
        readonly color: string;
        readonly price: number;
        readonly inStock: boolean;
      }[];
      readonly images: readonly { readonly url: string; readonly position: number }[];
      readonly sports: readonly { readonly slug: string }[];
    };
  };
}

describe('product endpoints (real database)', () => {
  let testApp: TestApp;

  async function listSlugs(query: Record<string, string | number>): Promise<readonly string[]> {
    const response = await request(testApp.app).get(PRODUCTS_PATH).query(query);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as ListBody).data.items.map((item) => item.slug);
  }

  beforeAll(async () => {
    testApp = createTestApp();
    const isReachable = await pingDatabase(testApp.pool, { timeoutMs: 5_000 });
    if (!isReachable) {
      throw new Error('Test database is not reachable. Check TEST_DATABASE_URL in .env.');
    }
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });
  });

  beforeEach(async () => {
    await truncateCatalog(testApp.pool);
    await insertCatalogFixtures(testApp.pool);
  });

  afterAll(async () => {
    await truncateCatalog(testApp.pool);
    await testApp.pool.end();
  });

  describe('GET /products', () => {
    it('is public and returns only active products, newest first, in the standard envelope', async () => {
      const response = await request(testApp.app).get(PRODUCTS_PATH);

      expect(response.status).toBe(HTTP_STATUS.OK);
      const body = response.body as ListBody;
      expect(body.success).toBe(true);
      expect(body.meta.requestId).toEqual(expect.any(String));
      expect(body.data.items.map((item) => item.slug)).toEqual(PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST);
      expect(body.data.pagination).toEqual({
        page: PAGINATION.FIRST_PAGE,
        limit: PAGINATION.DEFAULT_LIMIT,
        total: PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST.length,
        totalPages: 1,
      });
    });

    it('returns brand, category, primary image and price range per item', async () => {
      const response = await request(testApp.app).get(PRODUCTS_PATH);

      const item = (response.body as ListBody).data.items.find(
        (candidate) => candidate.slug === PRODUCT_SLUGS.RUNNING_SHOE,
      );
      expect(item).toMatchObject({
        name: 'Giày chạy bộ Aero 1',
        brand: { slug: BRAND_SLUGS.AEROFLEX },
        category: { slug: CATEGORY_SLUGS.RUNNING_SHOES },
        thumbnailUrl: 'https://img.example.com/aero-1-main.jpg',
        priceMin: 1_500_000,
        priceMax: 1_800_000,
      });
    });

    it('uses the base price and no thumbnail for a product without variants or images', async () => {
      const response = await request(testApp.app).get(PRODUCTS_PATH);

      const socks = (response.body as ListBody).data.items.find(
        (candidate) => candidate.slug === PRODUCT_SLUGS.SOCKS,
      );
      expect(socks).toMatchObject({ thumbnailUrl: null, priceMin: 90_000, priceMax: 90_000 });
    });

    it('paginates', async () => {
      const response = await request(testApp.app).get(PRODUCTS_PATH).query({ page: 2, limit: 3 });

      const body = response.body as ListBody;
      expect(body.data.items.map((item) => item.slug)).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
      expect(body.data.pagination).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
    });

    it('returns an empty page beyond the last one', async () => {
      const response = await request(testApp.app).get(PRODUCTS_PATH).query({ page: 9 });

      const body = response.body as ListBody;
      expect(body.data.items).toEqual([]);
      expect(body.data.pagination.total).toBe(4);
    });

    describe('sorting', () => {
      it('sorts by lowest price ascending', async () => {
        expect(await listSlugs({ sort: 'price_asc' })).toEqual([
          PRODUCT_SLUGS.SOCKS,
          PRODUCT_SLUGS.FOOTBALL_SHORTS,
          PRODUCT_SLUGS.GYM_TEE,
          PRODUCT_SLUGS.RUNNING_SHOE,
        ]);
      });

      it('sorts by lowest price descending', async () => {
        expect(await listSlugs({ sort: 'price_desc' })).toEqual([
          PRODUCT_SLUGS.RUNNING_SHOE,
          PRODUCT_SLUGS.GYM_TEE,
          PRODUCT_SLUGS.FOOTBALL_SHORTS,
          PRODUCT_SLUGS.SOCKS,
        ]);
      });
    });

    describe('filters', () => {
      it('filters by brand', async () => {
        expect(await listSlugs({ brand: BRAND_SLUGS.STRIDEX })).toEqual([
          PRODUCT_SLUGS.FOOTBALL_SHORTS,
          PRODUCT_SLUGS.GYM_TEE,
        ]);
      });

      it('filters by a child category', async () => {
        expect(await listSlugs({ category: CATEGORY_SLUGS.RUNNING_SHOES })).toEqual([
          PRODUCT_SLUGS.RUNNING_SHOE,
        ]);
      });

      it('includes sub-category products when filtering by a parent category', async () => {
        expect(await listSlugs({ category: CATEGORY_SLUGS.SHOES })).toEqual([
          PRODUCT_SLUGS.RUNNING_SHOE,
        ]);
      });

      it('filters by sport', async () => {
        expect(await listSlugs({ sport: SPORT_SLUGS.FOOTBALL })).toEqual([
          PRODUCT_SLUGS.FOOTBALL_SHORTS,
        ]);
      });

      it('filters by gender', async () => {
        expect(await listSlugs({ gender: 'women' })).toEqual([PRODUCT_SLUGS.GYM_TEE]);
      });

      it('filters by size', async () => {
        expect(await listSlugs({ size: '41' })).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
      });

      it.each(['Đen', 'đen', 'ĐEN', 'den'])(
        'filters by color regardless of case and accents (%s)',
        async (color) => {
          expect(await listSlugs({ color })).toEqual([
            PRODUCT_SLUGS.GYM_TEE,
            PRODUCT_SLUGS.RUNNING_SHOE,
          ]);
        },
      );

      it('applies size and color to the same variant', async () => {
        // 42/Trắng and 41/Đen exist, but 41/Trắng does not.
        expect(await listSlugs({ size: '42', color: 'Trắng' })).toEqual([
          PRODUCT_SLUGS.RUNNING_SHOE,
        ]);
        expect(await listSlugs({ size: '41', color: 'Trắng' })).toEqual([]);
      });

      it('lists a product once even when several variants match', async () => {
        expect(await listSlugs({ size: '42' })).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
      });

      it('filters by price using the variant override', async () => {
        // Aero 1 costs 1.5M, but its 42/Trắng variant costs 1.8M.
        expect(await listSlugs({ minPrice: 1_700_000 })).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
        expect(await listSlugs({ minPrice: 1_900_000 })).toEqual([]);
      });

      it('filters by an inclusive price range, including products without variants', async () => {
        expect(await listSlugs({ minPrice: 90_000, maxPrice: 250_000 })).toEqual([
          PRODUCT_SLUGS.SOCKS,
          PRODUCT_SLUGS.FOOTBALL_SHORTS,
        ]);
      });

      it('combines filters', async () => {
        expect(
          await listSlugs({ brand: BRAND_SLUGS.STRIDEX, gender: 'men', maxPrice: 300_000 }),
        ).toEqual([PRODUCT_SLUGS.FOOTBALL_SHORTS]);
      });

      it('returns an empty list for an unknown brand', async () => {
        expect(await listSlugs({ brand: 'khong-ton-tai' })).toEqual([]);
      });
    });

    describe('full-text search', () => {
      it('matches without accents', async () => {
        expect(await listSlugs({ q: 'giay chay bo' })).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
      });

      it('matches with accents and upper case', async () => {
        expect(await listSlugs({ q: 'GIÀY CHẠY' })).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
      });

      it('matches the letter đ as d', async () => {
        expect(await listSlugs({ q: 'bong da' })).toEqual([PRODUCT_SLUGS.FOOTBALL_SHORTS]);
      });

      it('searches the description too', async () => {
        expect(await listSlugs({ q: 'duong dai' })).toEqual([PRODUCT_SLUGS.RUNNING_SHOE]);
      });

      it('never returns draft or archived products', async () => {
        expect(await listSlugs({ q: 'nhap' })).toEqual([]);
        expect(await listSlugs({ q: 'ngung ban' })).toEqual([]);
      });

      it('combines with other filters', async () => {
        expect(await listSlugs({ q: 'the thao', brand: BRAND_SLUGS.AEROFLEX })).toEqual([
          PRODUCT_SLUGS.SOCKS,
        ]);
        expect(await listSlugs({ q: 'the thao', brand: BRAND_SLUGS.STRIDEX })).toEqual([]);
      });

      it('survives text that is not a valid search expression', async () => {
        expect(await listSlugs({ q: '"unbalanced -(' })).toEqual([]);
      });
    });

    describe('validation', () => {
      it.each([
        ['limit above the maximum', { limit: PAGINATION.MAX_LIMIT + 1 }],
        ['page 0', { page: 0 }],
        ['unknown gender', { gender: 'robots' }],
        ['unknown sort', { sort: 'cheapest' }],
        ['reversed price range', { minPrice: 500, maxPrice: 100 }],
        ['malformed brand slug', { brand: 'Not A Slug' }],
      ])('rejects %s with 400', async (_label, query) => {
        const response = await request(testApp.app).get(PRODUCTS_PATH).query(query);

        expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
        expect(response.body).toMatchObject({
          success: false,
          error: { code: ERROR_CODES.VALIDATION_ERROR },
        });
      });
    });
  });

  describe('GET /products/:slug', () => {
    it('returns the product with variants, images and sports', async () => {
      const response = await request(testApp.app).get(
        `${PRODUCTS_PATH}/${PRODUCT_SLUGS.RUNNING_SHOE}`,
      );

      expect(response.status).toBe(HTTP_STATUS.OK);
      const { product } = (response.body as DetailBody).data;
      expect(product).toMatchObject({
        slug: PRODUCT_SLUGS.RUNNING_SHOE,
        name: 'Giày chạy bộ Aero 1',
        description: 'Giày nhẹ và êm cho chạy đường dài',
        basePrice: 1_500_000,
        priceMin: 1_500_000,
        priceMax: 1_800_000,
        brand: { slug: BRAND_SLUGS.AEROFLEX },
        category: { slug: CATEGORY_SLUGS.RUNNING_SHOES },
      });
      expect(product.sports.map((sport) => sport.slug)).toEqual([SPORT_SLUGS.RUNNING]);
    });

    it('resolves variant prices (override or base) and stock', async () => {
      const response = await request(testApp.app).get(
        `${PRODUCTS_PATH}/${PRODUCT_SLUGS.RUNNING_SHOE}`,
      );

      const { variants } = (response.body as DetailBody).data.product;
      expect(variants).toHaveLength(3);
      expect(variants).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ size: '41', color: 'Đen', price: 1_500_000, inStock: true }),
          expect.objectContaining({ size: '42', color: 'Đen', price: 1_500_000, inStock: false }),
          expect.objectContaining({ size: '42', color: 'Trắng', price: 1_800_000, inStock: true }),
        ]),
      );
    });

    it('orders images by position', async () => {
      const response = await request(testApp.app).get(
        `${PRODUCTS_PATH}/${PRODUCT_SLUGS.RUNNING_SHOE}`,
      );

      const { images } = (response.body as DetailBody).data.product;
      expect(images.map((image) => image.position)).toEqual([0, 1]);
      expect(images[0]?.url).toBe('https://img.example.com/aero-1-main.jpg');
    });

    it('returns empty collections for a product without variants, images or sports', async () => {
      const response = await request(testApp.app).get(`${PRODUCTS_PATH}/${PRODUCT_SLUGS.SOCKS}`);

      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as DetailBody).data.product).toMatchObject({
        variants: [],
        images: [],
        sports: [],
        priceMin: 90_000,
        priceMax: 90_000,
      });
    });

    it.each([
      ['an unknown slug', 'khong-ton-tai'],
      ['a draft product', PRODUCT_SLUGS.DRAFT],
      ['an archived product', PRODUCT_SLUGS.ARCHIVED],
    ])('responds 404 PRODUCT_NOT_FOUND for %s', async (_label, slug) => {
      const response = await request(testApp.app).get(`${PRODUCTS_PATH}/${slug}`);

      expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
      expect(response.body).toMatchObject({
        success: false,
        error: { code: ERROR_CODES.PRODUCT_NOT_FOUND },
      });
    });

    it('rejects a malformed slug with 400', async () => {
      const response = await request(testApp.app).get(`${PRODUCTS_PATH}/Not%20A%20Slug`);

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(response.body).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } });
    });
  });
});
