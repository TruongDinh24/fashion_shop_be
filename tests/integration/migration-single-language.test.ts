/**
 * Migration 0007 (single-language catalog) on legacy-shaped data. The schema of the test database
 * is rebuilt up to 0006 (the bilingual shape), filled with vi + en rows, then migrated to the
 * latest version. The database is fully migrated again at the end of every test.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB_PATHS } from '../../src/constants/app.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const SINGLE_LANGUAGE_TAG = '0007_single_language';
const JOURNAL_FILE = join('meta', '_journal.json');

interface JournalEntry {
  readonly tag: string;
}
interface Journal {
  readonly entries: readonly JournalEntry[];
}

/** A copy of the migrations folder that stops before 0007 (the bilingual schema). */
function copyLegacyMigrations(): string {
  const folder = mkdtempSync(join(tmpdir(), 'fashionshop-legacy-migrations-'));
  mkdirSync(join(folder, 'meta'));
  const journal = JSON.parse(
    readFileSync(join(DB_PATHS.MIGRATIONS, JOURNAL_FILE), 'utf8'),
  ) as Journal & Record<string, never>;
  const cutoff = journal.entries.findIndex((entry) => entry.tag === SINGLE_LANGUAGE_TAG);
  const legacyEntries = journal.entries.slice(0, cutoff);
  writeFileSync(join(folder, JOURNAL_FILE), JSON.stringify({ ...journal, entries: legacyEntries }));
  for (const entry of legacyEntries) {
    const file = `${entry.tag}.sql`;
    writeFileSync(join(folder, file), readFileSync(join(DB_PATHS.MIGRATIONS, file), 'utf8'));
  }
  return folder;
}

describe('migration 0007: single-language catalog', () => {
  let testApp: TestApp;
  let legacyFolder: string;

  async function resetToLegacySchema(): Promise<void> {
    await testApp.pool.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
    await testApp.pool.query('DROP SCHEMA public CASCADE');
    await testApp.pool.query('CREATE SCHEMA public');
    await migrate(createDatabase(testApp.pool), { migrationsFolder: legacyFolder });
  }

  async function migrateToLatest(): Promise<void> {
    await migrate(createDatabase(testApp.pool), { migrationsFolder: DB_PATHS.MIGRATIONS });
  }

  /** Two products with vi + en text, one color without an English label, an order placed in en. */
  async function insertLegacyRows(): Promise<void> {
    const { pool } = testApp;
    await pool.query(`
      INSERT INTO brands (name, slug) VALUES ('Aeroflex', 'aeroflex');
      INSERT INTO colors (code, hex) VALUES ('black', '#111111'), ('blue', '#1E40AF');
      INSERT INTO color_translations (color_code, locale, label) VALUES
        ('black', 'vi', 'Đen'), ('black', 'en', 'Black'), ('blue', 'en', 'Blue');
    `);
    await pool.query(`
      WITH category AS (
        INSERT INTO categories (sort_order) VALUES (1) RETURNING id
      ), category_text AS (
        INSERT INTO category_translations (category_id, locale, name, slug)
        SELECT id, v.locale::locale, v.name, v.slug FROM category,
          (VALUES ('vi', 'Giày', 'giay'), ('en', 'Shoes', 'shoes')) AS v(locale, name, slug)
      ), sport AS (
        INSERT INTO sports DEFAULT VALUES RETURNING id
      ), sport_text AS (
        INSERT INTO sport_translations (sport_id, locale, name, slug)
        SELECT id, v.locale::locale, v.name, v.slug FROM sport,
          (VALUES ('vi', 'Chạy bộ', 'chay-bo'), ('en', 'Running', 'running')) AS v(locale, name, slug)
      ), product AS (
        INSERT INTO products (brand_id, category_id, gender, status, base_price)
        SELECT (SELECT id FROM brands LIMIT 1), category.id, 'men', 'active', 1500000 FROM category
        RETURNING id
      ), product_text AS (
        INSERT INTO product_translations (product_id, locale, name, slug, description)
        SELECT id, v.locale::locale, v.name, v.slug, v.description FROM product,
          (VALUES
            ('vi', 'Giày chạy bộ Aero', 'giay-chay-bo-aero', 'Nhẹ và êm'),
            ('en', 'Aero Running Shoes', 'aero-running-shoes', 'Light and soft')
          ) AS v(locale, name, slug, description)
      )
      INSERT INTO product_variants (product_id, sku, size, color_code, stock_quantity)
      SELECT id, 'aero-42-black', '42', 'black', 3 FROM product
    `);
    await pool.query(`
      WITH account AS (
        INSERT INTO users (email, password_hash, full_name) VALUES ('legacy@example.com', 'x', 'Legacy')
        RETURNING id
      )
      INSERT INTO orders (code, user_id, locale, subtotal, shipping_fee, total, recipient_name, phone,
        address_line, ward, district, province)
      SELECT 'FS260101-AAAAAA', id, 'en', 100, 0, 100, 'A', '0901234567', 'a', 'b', 'c', 'd' FROM account
    `);
  }

  beforeAll(() => {
    testApp = createTestApp();
    legacyFolder = copyLegacyMigrations();
  });

  afterAll(async () => {
    // Whatever a test left behind (even a migration that was refused), end on a clean, fully
    // migrated schema so the other integration files find the database as they expect.
    await resetToLegacySchema();
    await migrateToLatest();
    await testApp.pool.end();
    rmSync(legacyFolder, { recursive: true, force: true });
  });

  it('keeps the Vietnamese text on the base tables and drops the English one', async () => {
    await resetToLegacySchema();
    await insertLegacyRows();

    await migrateToLatest();

    const { pool } = testApp;
    const product = await pool.query<{ name: string; slug: string; description: string }>(
      'SELECT name, slug, description FROM products',
    );
    const category = await pool.query<{ name: string; slug: string }>(
      'SELECT name, slug FROM categories',
    );
    const sport = await pool.query<{ name: string; slug: string }>('SELECT name, slug FROM sports');
    const colors = await pool.query<{ code: string; label: string }>(
      'SELECT code, label FROM colors ORDER BY code',
    );
    expect(product.rows).toEqual([
      { name: 'Giày chạy bộ Aero', slug: 'giay-chay-bo-aero', description: 'Nhẹ và êm' },
    ]);
    expect(category.rows).toEqual([{ name: 'Giày', slug: 'giay' }]);
    expect(sport.rows).toEqual([{ name: 'Chạy bộ', slug: 'chay-bo' }]);
    // `blue` had no Vietnamese label: it shows its code (what the API used to fall back to).
    expect(colors.rows).toEqual([
      { code: 'black', label: 'Đen' },
      { code: 'blue', label: 'blue' },
    ]);
  });

  it('keeps variants, orders and the full-text search working', async () => {
    await resetToLegacySchema();
    await insertLegacyRows();

    await migrateToLatest();

    const { pool } = testApp;
    const variants = await pool.query('SELECT 1 FROM product_variants');
    const orders = await pool.query('SELECT code FROM orders');
    const search = await pool.query<{ slug: string }>(
      `SELECT slug FROM products
        WHERE to_tsvector('simple', immutable_unaccent(name || ' ' || description))
          @@ websearch_to_tsquery('simple', immutable_unaccent('giay chay'))`,
    );
    expect(variants.rowCount).toBe(1);
    expect(orders.rows).toEqual([{ code: 'FS260101-AAAAAA' }]);
    expect(search.rows).toEqual([{ slug: 'giay-chay-bo-aero' }]);
  });

  it('aborts, and changes nothing, when a product has no Vietnamese translation', async () => {
    await resetToLegacySchema();
    await insertLegacyRows();
    const { pool } = testApp;
    await pool.query("DELETE FROM product_translations WHERE locale = 'vi'");

    await expect(migrateToLatest()).rejects.toThrow(/no vi translation/);

    // The whole migration rolled back: the bilingual schema and its data are still there.
    const stillBilingual = await pool.query('SELECT 1 FROM product_translations');
    expect(stillBilingual.rowCount).toBe(1);
  });
});
