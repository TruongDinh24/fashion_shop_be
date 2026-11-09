/**
 * The sample-data seeder against the real test database (migrations run in beforeAll).
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import {
  SEED_CATEGORIES,
  SEED_COLORS,
  SEED_PRODUCTS,
  SEED_SPORTS,
} from '../../src/constants/catalog-seed.constants.js';
import { LOCALES, PAGINATION, type Locale } from '../../src/constants/catalog.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { seedCatalog } from '../../src/db/seed/catalog.seeder.js';
import { truncateCatalog } from '../helpers/catalog-fixtures.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

interface CountRow {
  readonly total: string;
}

interface ListItem {
  readonly slug: string;
  readonly name: string;
  readonly category: { readonly name: string };
}

interface ListBody {
  readonly data: {
    readonly items: readonly ListItem[];
    readonly pagination: { readonly total: number };
  };
}

interface DetailBody {
  readonly data: {
    readonly product: {
      readonly name: string;
      readonly description: string;
      readonly variants: readonly { readonly color: string; readonly colorCode: string }[];
    };
  };
}

const PRODUCTS_PATH = `${API_PREFIX}/products`;

/** Lower-case, accent-free words, mirroring how the `simple` search configuration sees a text. */
function words(text: string): ReadonlySet<string> {
  const folded = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
  return new Set(folded.split(/[^a-z0-9]+/).filter((word) => word !== ''));
}

function expectedSearchSlugs(locale: Locale, query: string): readonly string[] {
  const wanted = [...words(query)];
  return SEED_PRODUCTS.filter((product) => {
    const present = words(`${product.name[locale]} ${product.description[locale]}`);
    return wanted.every((word) => present.has(word));
  })
    .map((product) => product.slug[locale])
    .sort();
}

describe('catalog seeder (real database)', () => {
  let testApp: TestApp;

  async function countRows(table: string): Promise<number> {
    const { rows } = await testApp.pool.query<CountRow>(`SELECT count(*) AS total FROM ${table}`);
    return Number(rows[0]?.total ?? 0);
  }

  async function listAll(lang: Locale): Promise<ListBody> {
    const response = await request(testApp.app)
      .get(PRODUCTS_PATH)
      .query({ lang, limit: PAGINATION.MAX_LIMIT });
    expect(response.status).toBe(HTTP_STATUS.OK);
    return response.body as ListBody;
  }

  async function searchSlugs(lang: Locale, q: string): Promise<readonly string[]> {
    const response = await request(testApp.app)
      .get(PRODUCTS_PATH)
      .query({ lang, q, limit: PAGINATION.MAX_LIMIT });
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as ListBody).data.items.map((item) => item.slug).sort();
  }

  beforeAll(async () => {
    testApp = createTestApp();
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });
  });

  beforeEach(async () => {
    await truncateCatalog(testApp.pool);
  });

  afterAll(async () => {
    await truncateCatalog(testApp.pool);
    await testApp.pool.end();
  });

  it('creates every sample product with variants, images and sports', async () => {
    const summary = await seedCatalog(createDatabase(testApp.pool));

    expect(summary).toEqual({ productsCreated: SEED_PRODUCTS.length, productsSkipped: 0 });
    expect(await countRows('products')).toBe(SEED_PRODUCTS.length);
    expect(await countRows('product_variants')).toBeGreaterThan(SEED_PRODUCTS.length);
    expect(await countRows('product_images')).toBeGreaterThan(SEED_PRODUCTS.length);
    expect(await countRows('product_sports')).toBeGreaterThanOrEqual(SEED_PRODUCTS.length);
  });

  it('stores one translation per language for every product, category, sport and color', async () => {
    await seedCatalog(createDatabase(testApp.pool));

    expect(await countRows('product_translations')).toBe(SEED_PRODUCTS.length * LOCALES.length);
    expect(await countRows('category_translations')).toBe(SEED_CATEGORIES.length * LOCALES.length);
    expect(await countRows('sport_translations')).toBe(SEED_SPORTS.length * LOCALES.length);
    expect(await countRows('colors')).toBe(SEED_COLORS.length);
    expect(await countRows('color_translations')).toBe(SEED_COLORS.length * LOCALES.length);
  });

  it('is idempotent', async () => {
    const db = createDatabase(testApp.pool);
    await seedCatalog(db);
    const variantsAfterFirstRun = await countRows('product_variants');

    const second = await seedCatalog(db);

    expect(second).toEqual({ productsCreated: 0, productsSkipped: SEED_PRODUCTS.length });
    expect(await countRows('products')).toBe(SEED_PRODUCTS.length);
    expect(await countRows('product_translations')).toBe(SEED_PRODUCTS.length * LOCALES.length);
    expect(await countRows('category_translations')).toBe(SEED_CATEGORIES.length * LOCALES.length);
    expect(await countRows('sport_translations')).toBe(SEED_SPORTS.length * LOCALES.length);
    expect(await countRows('colors')).toBe(SEED_COLORS.length);
    expect(await countRows('product_variants')).toBe(variantsAfterFirstRun);
  });

  it.each(LOCALES)(
    'lists every product with its exact %s name (UTF-8 round trip)',
    async (lang) => {
      await seedCatalog(createDatabase(testApp.pool));

      const body = await listAll(lang);

      expect(body.data.pagination.total).toBe(SEED_PRODUCTS.length);
      expect(body.data.items.map((item) => item.name).sort()).toEqual(
        SEED_PRODUCTS.map((product) => product.name[lang]).sort(),
      );
      expect(body.data.items.map((item) => item.slug).sort()).toEqual(
        SEED_PRODUCTS.map((product) => product.slug[lang]).sort(),
      );
    },
  );

  it('stores Vietnamese descriptions and color labels with their diacritics', async () => {
    await seedCatalog(createDatabase(testApp.pool));
    const product = SEED_PRODUCTS[0];
    if (product === undefined) {
      throw new Error('Seed data has no products');
    }

    const response = await request(testApp.app).get(`${PRODUCTS_PATH}/${product.slug.vi}`);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const { data } = response.body as DetailBody;
    expect(data.product.name).toBe(product.name.vi);
    expect(data.product.description).toBe(product.description.vi);
    const labels = new Set(data.product.variants.map((variant) => variant.color));
    expect(labels).toEqual(new Set(product.colors.map((color) => color.label.vi)));
  });

  it('localizes color labels while keeping stable color codes', async () => {
    await seedCatalog(createDatabase(testApp.pool));
    const product = SEED_PRODUCTS[0];
    if (product === undefined) {
      throw new Error('Seed data has no products');
    }

    const response = await request(testApp.app)
      .get(`${PRODUCTS_PATH}/${product.slug.en}`)
      .query({ lang: 'en' });

    expect(response.status).toBe(HTTP_STATUS.OK);
    const { variants } = (response.body as DetailBody).data.product;
    expect(new Set(variants.map((variant) => variant.color))).toEqual(
      new Set(product.colors.map((color) => color.label.en)),
    );
    expect(new Set(variants.map((variant) => variant.colorCode))).toEqual(
      new Set(product.colors.map((color) => color.code)),
    );
  });

  it("finds Vietnamese products by unaccented text: 'giay chay bo'", async () => {
    await seedCatalog(createDatabase(testApp.pool));

    const found = await searchSlugs('vi', 'giay chay bo');

    expect(found.length).toBeGreaterThan(0);
    expect(found).toEqual(expectedSearchSlugs('vi', 'giay chay bo'));
  });

  it("finds English products by text: 'running shoes'", async () => {
    await seedCatalog(createDatabase(testApp.pool));

    const found = await searchSlugs('en', 'running shoes');

    expect(found.length).toBeGreaterThan(0);
    expect(found).toEqual(expectedSearchSlugs('en', 'running shoes'));
  });

  it('keeps the languages apart when searching', async () => {
    await seedCatalog(createDatabase(testApp.pool));

    expect(await searchSlugs('en', 'giay chay bo')).toEqual([]);
    expect(await searchSlugs('vi', 'running shoes')).toEqual([]);
  });
});
