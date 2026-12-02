/**
 * Verifies the committed migrations apply cleanly to the postgres-test DB.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { CATALOG_SEARCH } from '../../src/constants/catalog.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

interface ExtensionRow {
  readonly extname: string;
}

interface IndexRow {
  readonly tablename: string;
  readonly indexname: string;
}

interface ColumnRow {
  readonly column_name: string;
}

const REMOVED_TABLES = Object.freeze([
  'category_translations',
  'color_translations',
  'product_translations',
  'sport_translations',
] as const);

describe('database migrations', () => {
  let testApp: TestApp;

  async function columnsOf(table: string): Promise<readonly string[]> {
    const result = await testApp.pool.query<ColumnRow>(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2',
      ['public', table],
    );
    return result.rows.map((row) => row.column_name);
  }

  beforeAll(() => {
    testApp = createTestApp();
  });

  afterAll(async () => {
    await testApp.pool.end();
  });

  it('applies the baseline migration (pgcrypto extension)', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const result = await testApp.pool.query<ExtensionRow>(
      "SELECT extname FROM pg_extension WHERE extname = 'pgcrypto'",
    );

    expect(result.rows).toEqual([{ extname: 'pgcrypto' }]);
  });

  it('installs accent-insensitive full-text search support', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const extension = await testApp.pool.query<ExtensionRow>(
      "SELECT extname FROM pg_extension WHERE extname = 'unaccent'",
    );
    const folded = await testApp.pool.query<{ folded: string }>(
      `SELECT ${CATALOG_SEARCH.UNACCENT_FUNCTION}('Đường chạy bộ') AS folded`,
    );

    expect(extension.rows).toEqual([{ extname: 'unaccent' }]);
    expect(folded.rows).toEqual([{ folded: 'Duong chay bo' }]);
  });

  it('puts the full-text index on products and drops the translations one', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const indexes = await testApp.pool.query<IndexRow>(
      'SELECT tablename, indexname FROM pg_indexes WHERE indexname = ANY($1)',
      [[CATALOG_SEARCH.INDEX_NAME, CATALOG_SEARCH.TRANSLATIONS_INDEX_NAME]],
    );

    expect(indexes.rows).toEqual([{ tablename: 'products', indexname: CATALOG_SEARCH.INDEX_NAME }]);
  });

  it('has no translation tables, locale enum or orders.locale any more', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const tables = await testApp.pool.query<{ table_name: string }>(
      'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2)',
      ['public', [...REMOVED_TABLES]],
    );
    const locales = await testApp.pool.query(
      "SELECT 1 FROM pg_type WHERE typname = 'locale' AND typnamespace = 'public'::regnamespace",
    );

    expect(tables.rows).toEqual([]);
    expect(locales.rowCount).toBe(0);
    expect(await columnsOf('orders')).not.toContain('locale');
  });

  it('keeps name, slug, description and label on the base tables', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const [productColumns, categoryColumns, sportColumns, colorColumns, variantColumns] =
      await Promise.all([
        columnsOf('products'),
        columnsOf('categories'),
        columnsOf('sports'),
        columnsOf('colors'),
        columnsOf('product_variants'),
      ]);

    expect(productColumns).toEqual(expect.arrayContaining(['name', 'slug', 'description']));
    expect(categoryColumns).toEqual(expect.arrayContaining(['name', 'slug']));
    expect(sportColumns).toEqual(expect.arrayContaining(['name', 'slug']));
    expect(colorColumns).toEqual(expect.arrayContaining(['code', 'label', 'hex']));
    expect(variantColumns).toEqual(expect.arrayContaining(['color_code']));
    expect(variantColumns).not.toContain('color');
  });

  it('is idempotent when run twice', async () => {
    await expect(
      migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS }),
    ).resolves.toBeUndefined();
  });
});
