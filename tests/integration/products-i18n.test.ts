/**
 * Bilingual (vi/en) behavior of the product endpoints against the real test database.
 * Fixtures: every product has Vietnamese text; all but SOCKS also have English text. The
 * BADMINTON sport and the `blue` color exist in Vietnamese only (fallback cases).
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { pingDatabase } from '../../src/db/health.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  CATEGORY_SLUGS_EN,
  COLOR_CODES,
  insertCatalogFixtures,
  PRODUCT_SLUGS,
  PRODUCT_SLUGS_EN,
  PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST,
  PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST_EN,
  SPORT_SLUGS,
  SPORT_SLUGS_EN,
  truncateCatalog,
} from '../helpers/catalog-fixtures.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const PRODUCTS_PATH = `${API_PREFIX}/products`;

interface ListItem {
  readonly slug: string;
  readonly name: string;
  readonly brand: { readonly name: string; readonly slug: string };
  readonly category: { readonly name: string; readonly slug: string };
}

interface ListBody {
  readonly data: {
    readonly items: readonly ListItem[];
    readonly pagination: { readonly total: number };
  };
}

interface DetailBody {
  readonly data: {
    readonly product: ListItem & {
      readonly description: string;
      readonly variants: readonly {
        readonly size: string;
        readonly color: string;
        readonly colorCode: string;
        readonly colorHex: string | null;
      }[];
      readonly images: readonly { readonly alt: string; readonly position: number }[];
      readonly sports: readonly { readonly name: string; readonly slug: string }[];
    };
  };
}

describe('bilingual product endpoints (real database)', () => {
  let testApp: TestApp;

  async function listItems(query: Record<string, string | number>): Promise<readonly ListItem[]> {
    const response = await request(testApp.app).get(PRODUCTS_PATH).query(query);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as ListBody).data.items;
  }

  async function listSlugs(query: Record<string, string | number>): Promise<readonly string[]> {
    return (await listItems(query)).map((item) => item.slug);
  }

  async function getDetail(slug: string, lang?: string) {
    const response = await request(testApp.app)
      .get(`${PRODUCTS_PATH}/${slug}`)
      .query(lang === undefined ? {} : { lang });
    return response;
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

  describe('GET /products?lang=', () => {
    it('defaults to Vietnamese, same as ?lang=vi', async () => {
      const implicit = await listItems({});
      const explicit = await listItems({ lang: 'vi' });

      expect(explicit).toEqual(implicit);
      expect(implicit.map((item) => item.slug)).toEqual(PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST);
    });

    it('returns names, slugs and categories in Vietnamese with their diacritics intact', async () => {
      const items = await listItems({ lang: 'vi' });

      const shoe = items.find((item) => item.slug === PRODUCT_SLUGS.RUNNING_SHOE);
      expect(shoe).toMatchObject({
        name: 'Giày chạy bộ Aero 1',
        category: { name: 'Giày chạy bộ', slug: CATEGORY_SLUGS.RUNNING_SHOES },
      });
    });

    it('returns names, slugs and categories in English', async () => {
      const items = await listItems({ lang: 'en' });

      expect(items.map((item) => item.slug)).toEqual(PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST_EN);
      expect(items.find((item) => item.slug === PRODUCT_SLUGS_EN.RUNNING_SHOE)).toMatchObject({
        name: 'Aero 1 Running Shoes',
        category: { name: 'Running shoes', slug: CATEGORY_SLUGS_EN.RUNNING_SHOES },
      });
    });

    it('does not translate brands', async () => {
      const [vi, en] = await Promise.all([listItems({ lang: 'vi' }), listItems({ lang: 'en' })]);

      expect(vi.map((item) => item.brand)).toHaveLength(PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST.length);
      expect(en.map((item) => item.brand)).toEqual(vi.map((item) => item.brand));
    });

    it('falls back to the Vietnamese text for a product without an English translation', async () => {
      const items = await listItems({ lang: 'en' });

      expect(items.find((item) => item.slug === PRODUCT_SLUGS.SOCKS)).toMatchObject({
        name: 'Tất thể thao',
      });
    });

    it('keeps the total equal to the number of visible products in every language', async () => {
      const response = await request(testApp.app).get(PRODUCTS_PATH).query({ lang: 'en' });

      expect((response.body as ListBody).data.pagination.total).toBe(
        PUBLIC_PRODUCT_SLUGS_NEWEST_FIRST_EN.length,
      );
    });

    it.each([{ lang: 'fr' }, { lang: 'EN' }, { lang: '' }])(
      'rejects %j with 400',
      async (query) => {
        const response = await request(testApp.app).get(PRODUCTS_PATH).query(query);

        expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
        expect(response.body).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } });
      },
    );
  });

  describe('filters use the slugs of the requested language', () => {
    it('filters by an English category slug', async () => {
      expect(await listSlugs({ lang: 'en', category: CATEGORY_SLUGS_EN.RUNNING_SHOES })).toEqual([
        PRODUCT_SLUGS_EN.RUNNING_SHOE,
      ]);
    });

    it('includes sub-category products for an English parent category slug', async () => {
      expect(await listSlugs({ lang: 'en', category: CATEGORY_SLUGS_EN.SHOES })).toEqual([
        PRODUCT_SLUGS_EN.RUNNING_SHOE,
      ]);
    });

    it('filters by an English sport slug', async () => {
      expect(await listSlugs({ lang: 'en', sport: SPORT_SLUGS_EN.FOOTBALL })).toEqual([
        PRODUCT_SLUGS_EN.FOOTBALL_SHORTS,
      ]);
    });

    it('filters by a Vietnamese-only sport in Vietnamese', async () => {
      expect(await listSlugs({ sport: SPORT_SLUGS.BADMINTON })).toEqual([
        PRODUCT_SLUGS.FOOTBALL_SHORTS,
      ]);
    });

    it('accepts the Vietnamese slug of a sport that has no English translation under ?lang=en', async () => {
      expect(await listSlugs({ lang: 'en', sport: SPORT_SLUGS.BADMINTON })).toEqual([
        PRODUCT_SLUGS_EN.FOOTBALL_SHORTS,
      ]);
    });

    it('does not accept the slug of another language', async () => {
      expect(await listSlugs({ lang: 'en', category: CATEGORY_SLUGS.RUNNING_SHOES })).toEqual([]);
      expect(await listSlugs({ lang: 'en', sport: SPORT_SLUGS.RUNNING })).toEqual([]);
      expect(await listSlugs({ lang: 'vi', category: CATEGORY_SLUGS_EN.RUNNING_SHOES })).toEqual(
        [],
      );
    });

    it('filters by brand identically in both languages', async () => {
      expect(await listSlugs({ lang: 'vi', brand: BRAND_SLUGS.STRIDEX })).toEqual([
        PRODUCT_SLUGS.FOOTBALL_SHORTS,
        PRODUCT_SLUGS.GYM_TEE,
      ]);
      expect(await listSlugs({ lang: 'en', brand: BRAND_SLUGS.STRIDEX })).toEqual([
        PRODUCT_SLUGS_EN.FOOTBALL_SHORTS,
        PRODUCT_SLUGS_EN.GYM_TEE,
      ]);
    });

    it('matches a color by its code in any language', async () => {
      const expected = [PRODUCT_SLUGS.GYM_TEE, PRODUCT_SLUGS.RUNNING_SHOE];
      const expectedEn = [PRODUCT_SLUGS_EN.GYM_TEE, PRODUCT_SLUGS_EN.RUNNING_SHOE];

      expect(await listSlugs({ lang: 'vi', color: COLOR_CODES.BLACK })).toEqual(expected);
      expect(await listSlugs({ lang: 'en', color: COLOR_CODES.BLACK })).toEqual(expectedEn);
    });

    it('matches a color by its English label, ignoring case', async () => {
      expect(await listSlugs({ lang: 'en', color: 'BLACK' })).toEqual([
        PRODUCT_SLUGS_EN.GYM_TEE,
        PRODUCT_SLUGS_EN.RUNNING_SHOE,
      ]);
    });

    it('does not match a color by the Vietnamese label when browsing in English', async () => {
      expect(await listSlugs({ lang: 'en', color: 'Đen' })).toEqual([]);
      expect(await listSlugs({ lang: 'en', color: 'den' })).toEqual([]);
    });

    it('still matches a Vietnamese label without accents', async () => {
      expect(await listSlugs({ lang: 'vi', color: 'trang' })).toEqual([
        PRODUCT_SLUGS.FOOTBALL_SHORTS,
        PRODUCT_SLUGS.RUNNING_SHOE,
      ]);
    });
  });

  describe('full-text search runs in the requested language', () => {
    it('finds Vietnamese products without accents (lang=vi)', async () => {
      expect(await listSlugs({ lang: 'vi', q: 'giay chay bo' })).toEqual([
        PRODUCT_SLUGS.RUNNING_SHOE,
      ]);
    });

    it('finds English products (lang=en)', async () => {
      expect(await listSlugs({ lang: 'en', q: 'running shoes' })).toEqual([
        PRODUCT_SLUGS_EN.RUNNING_SHOE,
      ]);
    });

    it('searches English descriptions too', async () => {
      expect(await listSlugs({ lang: 'en', q: 'quick drying' })).toEqual([
        PRODUCT_SLUGS_EN.GYM_TEE,
      ]);
    });

    it('does not match English text when searching in Vietnamese, or the reverse', async () => {
      expect(await listSlugs({ lang: 'vi', q: 'running shoes' })).toEqual([]);
      expect(await listSlugs({ lang: 'en', q: 'giay chay bo' })).toEqual([]);
    });

    it('does not find a product through a language it is not translated into', async () => {
      expect(await listSlugs({ lang: 'vi', q: 'tat the thao' })).toEqual([PRODUCT_SLUGS.SOCKS]);
      expect(await listSlugs({ lang: 'en', q: 'tat the thao' })).toEqual([]);
    });

    it('never returns draft or archived products in any language', async () => {
      expect(await listSlugs({ lang: 'en', q: 'draft' })).toEqual([]);
      expect(await listSlugs({ lang: 'en', q: 'discontinued' })).toEqual([]);
    });

    it('combines with filters', async () => {
      expect(await listSlugs({ lang: 'en', q: 'shorts', brand: BRAND_SLUGS.STRIDEX })).toEqual([
        PRODUCT_SLUGS_EN.FOOTBALL_SHORTS,
      ]);
      expect(await listSlugs({ lang: 'en', q: 'shorts', brand: BRAND_SLUGS.AEROFLEX })).toEqual([]);
    });

    it('uses the GIN index (same expression as the migration)', async () => {
      const client = await testApp.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL enable_seqscan = off');
        await client.query('SET LOCAL enable_indexscan = off');
        const plan = await client.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN SELECT product_id FROM product_translations
           WHERE to_tsvector('simple'::regconfig, immutable_unaccent(name || ' ' || description))
                 @@ websearch_to_tsquery('simple'::regconfig, immutable_unaccent('giay'))`,
        );
        await client.query('ROLLBACK');

        expect(plan.rows.map((row) => row['QUERY PLAN']).join('\n')).toContain(
          'product_translations_search_idx',
        );
      } finally {
        client.release();
      }
    });
  });

  describe('GET /products/:slug?lang=', () => {
    it('returns the Vietnamese product by its Vietnamese slug (default language)', async () => {
      const response = await getDetail(PRODUCT_SLUGS.RUNNING_SHOE);

      expect(response.status).toBe(HTTP_STATUS.OK);
      const { product } = (response.body as DetailBody).data;
      expect(product).toMatchObject({
        slug: PRODUCT_SLUGS.RUNNING_SHOE,
        name: 'Giày chạy bộ Aero 1',
        description: 'Giày nhẹ và êm cho chạy đường dài',
        category: { name: 'Giày chạy bộ', slug: CATEGORY_SLUGS.RUNNING_SHOES },
      });
      expect(product.sports).toEqual([{ name: 'Chạy bộ', slug: SPORT_SLUGS.RUNNING }]);
    });

    it('returns the English product by its English slug', async () => {
      const response = await getDetail(PRODUCT_SLUGS_EN.RUNNING_SHOE, 'en');

      expect(response.status).toBe(HTTP_STATUS.OK);
      const { product } = (response.body as DetailBody).data;
      expect(product).toMatchObject({
        slug: PRODUCT_SLUGS_EN.RUNNING_SHOE,
        name: 'Aero 1 Running Shoes',
        description: 'Light and cushioned shoes for long-distance running',
        category: { name: 'Running shoes', slug: CATEGORY_SLUGS_EN.RUNNING_SHOES },
      });
      expect(product.sports).toEqual([{ name: 'Running', slug: SPORT_SLUGS_EN.RUNNING }]);
    });

    it('localizes color labels and keeps the stable code and hex', async () => {
      const vi = (await getDetail(PRODUCT_SLUGS.RUNNING_SHOE, 'vi')).body as DetailBody;
      const en = (await getDetail(PRODUCT_SLUGS_EN.RUNNING_SHOE, 'en')).body as DetailBody;

      expect(vi.data.product.variants).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ colorCode: 'black', color: 'Đen', colorHex: '#111111' }),
          expect.objectContaining({ colorCode: 'white', color: 'Trắng', colorHex: '#FFFFFF' }),
        ]),
      );
      expect(en.data.product.variants).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ colorCode: 'black', color: 'Black', colorHex: '#111111' }),
          expect.objectContaining({ colorCode: 'white', color: 'White', colorHex: '#FFFFFF' }),
        ]),
      );
    });

    it('falls back to the Vietnamese label for a color without an English one', async () => {
      const response = await getDetail(PRODUCT_SLUGS_EN.GYM_TEE, 'en');

      const { variants } = (response.body as DetailBody).data.product;
      expect(variants).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ colorCode: 'blue', color: 'Xanh' }),
          expect.objectContaining({ colorCode: 'black', color: 'Black' }),
        ]),
      );
    });

    it('falls back to the Vietnamese name for a sport without an English translation', async () => {
      const response = await getDetail(PRODUCT_SLUGS_EN.FOOTBALL_SHORTS, 'en');

      const { sports } = (response.body as DetailBody).data.product;
      expect(sports).toEqual(
        expect.arrayContaining([
          { name: 'Football', slug: SPORT_SLUGS_EN.FOOTBALL },
          { name: 'Cầu lông', slug: SPORT_SLUGS.BADMINTON },
        ]),
      );
      expect(sports).toHaveLength(2);
    });

    it('serves a product without an English translation under its Vietnamese slug', async () => {
      const response = await getDetail(PRODUCT_SLUGS.SOCKS, 'en');

      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as DetailBody).data.product).toMatchObject({
        slug: PRODUCT_SLUGS.SOCKS,
        name: 'Tất thể thao',
      });
    });

    it('uses the localized product name as alt text unless an alt text is stored', async () => {
      const vi = (await getDetail(PRODUCT_SLUGS.RUNNING_SHOE, 'vi')).body as DetailBody;
      const en = (await getDetail(PRODUCT_SLUGS_EN.RUNNING_SHOE, 'en')).body as DetailBody;

      expect(vi.data.product.images.map((image) => image.alt)).toEqual([
        'Giày chạy bộ Aero 1',
        'Mặt bên giày Aero 1',
      ]);
      expect(en.data.product.images.map((image) => image.alt)).toEqual([
        'Aero 1 Running Shoes',
        'Mặt bên giày Aero 1',
      ]);
    });

    it.each([
      ['a Vietnamese slug with lang=en', PRODUCT_SLUGS.RUNNING_SHOE, 'en'],
      ['an English slug with lang=vi', PRODUCT_SLUGS_EN.RUNNING_SHOE, 'vi'],
      ['an English slug without lang', PRODUCT_SLUGS_EN.RUNNING_SHOE, undefined],
      ['a draft product by its English slug', PRODUCT_SLUGS_EN.DRAFT, 'en'],
      ['an archived product by its English slug', PRODUCT_SLUGS_EN.ARCHIVED, 'en'],
      ['an unknown slug', 'khong-ton-tai', 'en'],
    ])('responds 404 PRODUCT_NOT_FOUND for %s', async (_label, slug, lang) => {
      const response = await getDetail(slug, lang);

      expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
      expect(response.body).toMatchObject({
        success: false,
        error: { code: ERROR_CODES.PRODUCT_NOT_FOUND },
      });
    });

    it('rejects an unsupported language with 400', async () => {
      const response = await getDetail(PRODUCT_SLUGS.RUNNING_SHOE, 'fr');

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(response.body).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } });
    });
  });
});
