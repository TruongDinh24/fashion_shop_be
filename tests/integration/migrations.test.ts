/**
 * Verifies the committed migrations apply cleanly to the postgres-test DB.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { CATALOG_SEARCH, LOCALES } from '../../src/constants/catalog.constants.js';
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

const TRANSLATION_TABLES = Object.freeze([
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

  it('puts the full-text index on product_translations and drops the legacy one', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const indexes = await testApp.pool.query<IndexRow>(
      'SELECT tablename, indexname FROM pg_indexes WHERE indexname = ANY($1)',
      [[CATALOG_SEARCH.INDEX_NAME, CATALOG_SEARCH.LEGACY_INDEX_NAME]],
    );

    expect(indexes.rows).toEqual([
      { tablename: 'product_translations', indexname: CATALOG_SEARCH.INDEX_NAME },
    ]);
  });

  it('creates the translation tables and the locale enum', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const tables = await testApp.pool.query<{ table_name: string }>(
      'SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2) ORDER BY table_name',
      ['public', [...TRANSLATION_TABLES, 'colors']],
    );
    const locales = await testApp.pool.query<{ enumlabel: string }>(
      "SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'locale' ORDER BY e.enumsortorder",
    );

    expect(tables.rows.map((row) => row.table_name)).toEqual(
      [...TRANSLATION_TABLES, 'colors'].sort(),
    );
    expect(locales.rows.map((row) => row.enumlabel)).toEqual([...LOCALES]);
  });

  it('moves language-dependent columns out of the base tables', async () => {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });

    const [productColumns, categoryColumns, sportColumns, variantColumns] = await Promise.all([
      columnsOf('products'),
      columnsOf('categories'),
      columnsOf('sports'),
      columnsOf('product_variants'),
    ]);

    expect(productColumns).not.toEqual(expect.arrayContaining(['name']));
    expect(productColumns).not.toEqual(expect.arrayContaining(['slug']));
    expect(productColumns).not.toEqual(expect.arrayContaining(['description']));
    expect(categoryColumns).not.toEqual(expect.arrayContaining(['name']));
    expect(categoryColumns).not.toEqual(expect.arrayContaining(['slug']));
    expect(sportColumns).not.toEqual(expect.arrayContaining(['name']));
    expect(sportColumns).not.toEqual(expect.arrayContaining(['slug']));
    expect(variantColumns).toEqual(expect.arrayContaining(['color_code']));
    expect(variantColumns).not.toEqual(expect.arrayContaining(['color']));
    expect(variantColumns).not.toEqual(expect.arrayContaining(['color_hex']));
  });

  it('is idempotent when run twice', async () => {
    await expect(
      migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS }),
    ).resolves.toBeUndefined();
  });
});
