import {
  SEED_BRANDS,
  SEED_CATEGORIES,
  SEED_COLORS,
  SEED_SPORTS,
} from '../../constants/catalog-seed.constants.js';
import type { Database } from '../client.js';
import { brands, categories, colors, sports } from '../schema/index.js';

export type IdsByKey = ReadonlyMap<string, string>;

/** Either the database or a transaction on it. */
export type SeedExecutor = Pick<Database, 'insert' | 'select'>;

export interface TaxonomyIds {
  /** Brand slug -> id. */
  readonly brandIds: IdsByKey;
  /** Category `key` -> id. */
  readonly categoryIds: IdsByKey;
  /** Sport `key` -> id. */
  readonly sportIds: IdsByKey;
}

export function requireId(ids: IdsByKey, key: string): string {
  const id = ids.get(key);
  if (id === undefined) {
    throw new Error(`Seed data references unknown key: ${key}`);
  }
  return id;
}

async function upsertBrands(db: SeedExecutor): Promise<IdsByKey> {
  await db
    .insert(brands)
    .values([...SEED_BRANDS])
    .onConflictDoNothing();
  const rows = await db.select({ id: brands.id, slug: brands.slug }).from(brands);
  return new Map(rows.map((row) => [row.slug, row.id]));
}

async function upsertColors(db: SeedExecutor): Promise<void> {
  await db
    .insert(colors)
    .values(SEED_COLORS.map(({ code, hex, label }) => ({ code, hex, label })))
    .onConflictDoNothing();
}

/** Sports are matched by slug; missing ones are added. */
async function upsertSports(db: SeedExecutor): Promise<IdsByKey> {
  const existing = await db.select({ id: sports.id, slug: sports.slug }).from(sports);
  const idsBySlug = new Map(existing.map((row) => [row.slug, row.id]));

  const ids = new Map<string, string>();
  for (const sport of SEED_SPORTS) {
    let id = idsBySlug.get(sport.slug);
    if (id === undefined) {
      const [inserted] = await db
        .insert(sports)
        .values({ name: sport.name, slug: sport.slug })
        .returning({ id: sports.id });
      if (inserted === undefined) {
        throw new Error(`Failed to insert sport ${sport.key}`);
      }
      id = inserted.id;
    }
    ids.set(sport.key, id);
  }
  return ids;
}

/** Same as sports, but parents (listed first) are resolved so children can reference them. */
async function upsertCategories(db: SeedExecutor): Promise<IdsByKey> {
  const existing = await db.select({ id: categories.id, slug: categories.slug }).from(categories);
  const idsBySlug = new Map(existing.map((row) => [row.slug, row.id]));

  const ids = new Map<string, string>();
  for (const category of SEED_CATEGORIES) {
    let id = idsBySlug.get(category.slug);
    if (id === undefined) {
      const [inserted] = await db
        .insert(categories)
        .values({
          parentId: category.parent === undefined ? null : requireId(ids, category.parent),
          sortOrder: category.sortOrder,
          name: category.name,
          slug: category.slug,
        })
        .returning({ id: categories.id });
      if (inserted === undefined) {
        throw new Error(`Failed to insert category ${category.key}`);
      }
      id = inserted.id;
    }
    ids.set(category.key, id);
  }
  return ids;
}

/**
 * Insert-if-missing for brands, colors, sports and categories (matched by slug/code). Returns the
 * ids the products need.
 */
export async function upsertTaxonomy(db: SeedExecutor): Promise<TaxonomyIds> {
  const brandIds = await upsertBrands(db);
  await upsertColors(db);
  const sportIds = await upsertSports(db);
  const categoryIds = await upsertCategories(db);
  return { brandIds, categoryIds, sportIds };
}
