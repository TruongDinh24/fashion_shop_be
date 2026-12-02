/**
 * GET /catalog/filters against the real test database.
 * The fixtures (see tests/helpers) contain 4 public products, 2 non-public ones, and
 * `insertUnusedCatalogRows` adds brands/categories/sports/colors/sizes that no public product uses.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { PRODUCT_GENDERS, PRODUCT_SORTS } from '../../src/constants/catalog.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { pingDatabase } from '../../src/db/health.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  COLOR_CODES,
  insertCatalogFixtures,
  PRODUCT_SLUGS,
  SPORT_SLUGS,
  truncateCatalog,
} from '../helpers/catalog-fixtures.js';
import { insertUnusedCatalogRows, UNUSED } from '../helpers/catalog-unused-fixtures.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const FILTERS_PATH = `${API_PREFIX}/catalog/filters`;
const PRODUCTS_PATH = `${API_PREFIX}/products`;

interface Option {
  readonly name: string;
  readonly slug: string;
}

interface FiltersBody {
  readonly success: boolean;
  readonly data: {
    readonly categories: readonly (Option & { readonly children: readonly Option[] })[];
    readonly brands: readonly Option[];
    readonly sports: readonly Option[];
    readonly colors: readonly {
      readonly code: string;
      readonly label: string;
      readonly hex: string | null;
    }[];
    readonly sizes: readonly string[];
    readonly genders: readonly string[];
    readonly sorts: readonly string[];
    readonly price: { readonly min: number | null; readonly max: number | null };
  };
}

interface ProductsBody {
  readonly data: { readonly pagination: { readonly total: number } };
}

function bySlug<TOption extends { readonly slug: string }>(
  options: readonly TOption[],
): readonly TOption[] {
  return [...options].sort((left, right) => left.slug.localeCompare(right.slug));
}

describe('GET /catalog/filters (real database)', () => {
  let testApp: TestApp;

  async function getFilters(query: Record<string, string> = {}): Promise<FiltersBody['data']> {
    const response = await request(testApp.app).get(FILTERS_PATH).query(query);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as FiltersBody).data;
  }

  async function productTotal(query: Record<string, string>): Promise<number> {
    const response = await request(testApp.app).get(PRODUCTS_PATH).query(query);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as ProductsBody).data.pagination.total;
  }

  async function orderCategories(): Promise<void> {
    const setOrder = 'UPDATE categories SET sort_order = $2 WHERE slug = $1';
    await testApp.pool.query(setOrder, [CATEGORY_SLUGS.APPAREL, 1]);
    await testApp.pool.query(setOrder, [CATEGORY_SLUGS.SHOES, 2]);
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
    await insertUnusedCatalogRows(testApp.pool);
  });

  afterAll(async () => {
    await truncateCatalog(testApp.pool);
    await testApp.pool.end();
  });

  it('answers 200 with the success envelope and every option group', async () => {
    const response = await request(testApp.app).get(FILTERS_PATH);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const body = response.body as FiltersBody & { readonly meta: { readonly requestId: string } };
    expect(body.success).toBe(true);
    expect(body.meta.requestId).toEqual(expect.any(String));
    expect(Object.keys(body.data).sort()).toEqual(
      ['brands', 'categories', 'colors', 'genders', 'price', 'sizes', 'sorts', 'sports'].sort(),
    );
  });

  it('ignores a leftover ?lang parameter', async () => {
    expect(await getFilters({ lang: 'en' })).toEqual(await getFilters());
  });

  describe('categories', () => {
    it('nests used sub-categories under their parent', async () => {
      await orderCategories();

      const { categories } = await getFilters();

      expect(categories).toEqual([
        { name: 'Áo quần', slug: CATEGORY_SLUGS.APPAREL, children: [] },
        {
          name: 'Giày',
          slug: CATEGORY_SLUGS.SHOES,
          children: [{ name: 'Giày chạy bộ', slug: CATEGORY_SLUGS.RUNNING_SHOES }],
        },
      ]);
    });

    it('orders by sort_order', async () => {
      await orderCategories();
      expect((await getFilters()).categories.map((category) => category.slug)).toEqual([
        CATEGORY_SLUGS.APPAREL,
        CATEGORY_SLUGS.SHOES,
      ]);

      await testApp.pool.query('UPDATE categories SET sort_order = 3 WHERE slug = $1', [
        CATEGORY_SLUGS.APPAREL,
      ]);

      expect((await getFilters()).categories.map((category) => category.slug)).toEqual([
        CATEGORY_SLUGS.SHOES,
        CATEGORY_SLUGS.APPAREL,
      ]);
    });

    it('hides categories that only draft products or nobody use', async () => {
      const slugs = (await getFilters()).categories.flatMap((category) => [
        category.slug,
        ...category.children.map((child) => child.slug),
      ]);

      expect(slugs).not.toContain(UNUSED.CATEGORY_DRAFT_ONLY);
      expect(slugs).not.toContain(UNUSED.CATEGORY_NO_PRODUCTS);
    });

    it('offers a category created later, and its slug filters products', async () => {
      const newSlug = 'tat-vo';
      await testApp.pool.query(
        `WITH new_category AS (
           INSERT INTO categories (name, slug) VALUES ('Tất & vớ', $2) RETURNING id
         )
         UPDATE products SET category_id = (SELECT id FROM new_category) WHERE slug = $1`,
        [PRODUCT_SLUGS.SOCKS, newSlug],
      );

      const { categories } = await getFilters();

      expect(categories).toContainEqual({ name: 'Tất & vớ', slug: newSlug, children: [] });
      expect(await productTotal({ category: newSlug })).toBe(1);
    });

    it('drops a parent and its child once their last public product is archived', async () => {
      await testApp.pool.query("UPDATE products SET status = 'archived' WHERE slug = $1", [
        PRODUCT_SLUGS.RUNNING_SHOE,
      ]);

      const { categories } = await getFilters();

      expect(categories.map((category) => category.slug)).toEqual([CATEGORY_SLUGS.APPAREL]);
    });
  });

  describe('brands', () => {
    it('lists brands of public products by name, hiding unused and draft-only brands', async () => {
      const { brands } = await getFilters();

      expect(brands).toEqual([
        { name: 'Aeroflex', slug: BRAND_SLUGS.AEROFLEX },
        { name: 'Stridex', slug: BRAND_SLUGS.STRIDEX },
      ]);
      const slugs = brands.map((brand) => brand.slug);
      expect(slugs).not.toContain(UNUSED.BRAND_NO_PRODUCTS);
      expect(slugs).not.toContain(UNUSED.BRAND_DRAFT_ONLY);
    });
  });

  describe('sports', () => {
    it('lists names and slugs, hiding sports only a draft uses', async () => {
      const { sports } = await getFilters();

      expect(bySlug(sports)).toEqual(
        bySlug([
          { name: 'Chạy bộ', slug: SPORT_SLUGS.RUNNING },
          { name: 'Bóng đá', slug: SPORT_SLUGS.FOOTBALL },
          { name: 'Cầu lông', slug: SPORT_SLUGS.BADMINTON },
        ]),
      );
      expect(sports.map((sport) => sport.slug)).not.toContain(UNUSED.SPORT_DRAFT_ONLY);
    });
  });

  describe('colors', () => {
    it('lists labels with their hex, hiding unused and draft-only colors', async () => {
      const { colors } = await getFilters();

      expect([...colors].sort((a, b) => a.code.localeCompare(b.code))).toEqual([
        { code: COLOR_CODES.BLACK, label: 'Đen', hex: '#111111' },
        { code: COLOR_CODES.BLUE, label: 'Xanh', hex: '#1E40AF' },
        { code: COLOR_CODES.WHITE, label: 'Trắng', hex: '#FFFFFF' },
      ]);
    });
  });

  describe('sizes', () => {
    it('lists the sizes of public variants: numbers first, then apparel sizes', async () => {
      const { sizes } = await getFilters();

      expect(sizes).toEqual(['41', '42', 'S', 'M']);
      expect(sizes).not.toContain(UNUSED.SIZE_DRAFT_ONLY);
    });
  });

  describe('price', () => {
    it('spans the cheapest to the dearest effective price of public products', async () => {
      const { price } = await getFilters();

      // SOCKS (no variants, base price 90k) .. RUNNING_SHOE white variant override (1.8M).
      // The draft product (10k base, 9M variant) must not widen the range.
      expect(price).toEqual({ min: 90_000, max: 1_800_000 });
    });
  });

  it('lists every gender and sort option', async () => {
    const { genders, sorts } = await getFilters();

    expect(genders).toEqual([...PRODUCT_GENDERS]);
    expect(sorts).toEqual([...PRODUCT_SORTS]);
  });

  it('returns empty groups and a null price range for an empty catalog', async () => {
    await truncateCatalog(testApp.pool);

    const data = await getFilters();

    expect(data).toMatchObject({
      categories: [],
      brands: [],
      sports: [],
      colors: [],
      sizes: [],
      price: { min: null, max: null },
    });
  });

  describe('every offered option finds products', () => {
    it('category and sub-category slugs', async () => {
      const { categories } = await getFilters();
      const slugs = categories.flatMap((category) => [
        category.slug,
        ...category.children.map((child) => child.slug),
      ]);

      expect(slugs.length).toBeGreaterThan(0);
      for (const slug of slugs) {
        expect(await productTotal({ category: slug }), `category ${slug}`).toBeGreaterThan(0);
      }
    });

    it('brand slugs', async () => {
      for (const { slug } of (await getFilters()).brands) {
        expect(await productTotal({ brand: slug }), `brand ${slug}`).toBeGreaterThan(0);
      }
    });

    it('sport slugs', async () => {
      const { sports } = await getFilters();

      expect(sports.length).toBeGreaterThan(0);
      for (const { slug } of sports) {
        expect(await productTotal({ sport: slug }), `sport ${slug}`).toBeGreaterThan(0);
      }
    });

    it('color codes', async () => {
      for (const { code } of (await getFilters()).colors) {
        expect(await productTotal({ color: code }), `color ${code}`).toBeGreaterThan(0);
      }
    });

    it('color labels', async () => {
      for (const { label } of (await getFilters()).colors) {
        expect(await productTotal({ color: label }), `color ${label}`).toBeGreaterThan(0);
      }
    });

    it('sizes', async () => {
      for (const size of (await getFilters()).sizes) {
        expect(await productTotal({ size }), `size ${size}`).toBeGreaterThan(0);
      }
    });

    it('price bounds', async () => {
      const { price } = await getFilters();

      expect(price.min).not.toBeNull();
      expect(price.max).not.toBeNull();
      expect(
        await productTotal({
          minPrice: String(price.min ?? 0),
          maxPrice: String(price.max ?? 0),
        }),
      ).toBeGreaterThan(0);
    });
  });
});
