import { eq } from 'drizzle-orm';
import {
  SEED_BRANDS,
  SEED_CATEGORIES,
  SEED_COLORS,
  SEED_SPORTS,
  type Localized,
} from '../../constants/catalog-seed.constants.js';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../../constants/catalog.constants.js';
import type { Database } from '../client.js';
import {
  brands,
  categories,
  categoryTranslations,
  colors,
  colorTranslations,
  sports,
  sportTranslations,
} from '../schema/index.js';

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

/** One (locale, text) pair per supported language, in `LOCALES` order. */
function perLocale(text: Localized): readonly { readonly locale: Locale; readonly text: string }[] {
  return LOCALES.map((locale) => ({ locale, text: text[locale] }));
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
    .values(SEED_COLORS.map(({ code, hex }) => ({ code, hex })))
    .onConflictDoNothing();
  await db
    .insert(colorTranslations)
    .values(
      SEED_COLORS.flatMap((color) =>
        perLocale(color.label).map(({ locale, text }) => ({
          colorCode: color.code,
          locale,
          label: text,
        })),
      ),
    )
    .onConflictDoNothing();
}

/** Sports are matched by their default-language slug; missing translations are added. */
async function upsertSports(db: SeedExecutor): Promise<IdsByKey> {
  const existing = await db
    .select({ id: sportTranslations.sportId, slug: sportTranslations.slug })
    .from(sportTranslations)
    .where(eq(sportTranslations.locale, DEFAULT_LOCALE));
  const idsBySlug = new Map(existing.map((row) => [row.slug, row.id]));

  const ids = new Map<string, string>();
  for (const sport of SEED_SPORTS) {
    let id = idsBySlug.get(sport.slug[DEFAULT_LOCALE]);
    if (id === undefined) {
      const [inserted] = await db.insert(sports).values({}).returning({ id: sports.id });
      if (inserted === undefined) {
        throw new Error(`Failed to insert sport ${sport.key}`);
      }
      id = inserted.id;
    }
    ids.set(sport.key, id);
    const sportId = id;
    await db
      .insert(sportTranslations)
      .values(
        LOCALES.map((locale) => ({
          sportId,
          locale,
          name: sport.name[locale],
          slug: sport.slug[locale],
        })),
      )
      .onConflictDoNothing();
  }
  return ids;
}

/** Same as sports, but parents (listed first) are resolved so children can reference them. */
async function upsertCategories(db: SeedExecutor): Promise<IdsByKey> {
  const existing = await db
    .select({ id: categoryTranslations.categoryId, slug: categoryTranslations.slug })
    .from(categoryTranslations)
    .where(eq(categoryTranslations.locale, DEFAULT_LOCALE));
  const idsBySlug = new Map(existing.map((row) => [row.slug, row.id]));

  const ids = new Map<string, string>();
  for (const category of SEED_CATEGORIES) {
    let id = idsBySlug.get(category.slug[DEFAULT_LOCALE]);
    if (id === undefined) {
      const [inserted] = await db
        .insert(categories)
        .values({
          parentId: category.parent === undefined ? null : requireId(ids, category.parent),
          sortOrder: category.sortOrder,
        })
        .returning({ id: categories.id });
      if (inserted === undefined) {
        throw new Error(`Failed to insert category ${category.key}`);
      }
      id = inserted.id;
    }
    ids.set(category.key, id);
    const categoryId = id;
    await db
      .insert(categoryTranslations)
      .values(
        LOCALES.map((locale) => ({
          categoryId,
          locale,
          name: category.name[locale],
          slug: category.slug[locale],
        })),
      )
      .onConflictDoNothing();
  }
  return ids;
}

/**
 * Insert-if-missing for brands, colors, sports and categories (matched by slug/code), adding any
 * missing translation. Returns the ids the products need.
 */
export async function upsertTaxonomy(db: SeedExecutor): Promise<TaxonomyIds> {
  const brandIds = await upsertBrands(db);
  await upsertColors(db);
  const sportIds = await upsertSports(db);
  const categoryIds = await upsertCategories(db);
  return { brandIds, categoryIds, sportIds };
}
