import {
  and,
  eq,
  exists,
  gte,
  inArray,
  lte,
  notExists,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  CATALOG_SEARCH,
  DEFAULT_LOCALE,
  PUBLIC_PRODUCT_STATUS,
  type Locale,
} from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  categories,
  categoryTranslations,
  colorTranslations,
  productSports,
  productTranslations,
  productVariants,
  products,
  sportTranslations,
} from '../../db/schema/index.js';
import type { LocalizedProductFilters } from './products.types.js';

/** Price a shopper pays for a variant: its own price, else the product's base price. */
export const effectiveVariantPrice = sql<number>`coalesce(${productVariants.price}, ${products.basePrice})`;

const SEARCH_CONFIG = sql.raw(`'${CATALOG_SEARCH.CONFIG}'::regconfig`);
const UNACCENT = sql.raw(CATALOG_SEARCH.UNACCENT_FUNCTION);

/**
 * Must stay textually equivalent to the expression of `product_translations_search_idx`
 * (migration 0004) or PostgreSQL will not use the GIN index.
 */
const searchDocument = sql`to_tsvector(${SEARCH_CONFIG}, ${UNACCENT}(${productTranslations.name} || ' ' || ${productTranslations.description}))`;

/**
 * Case- and accent-insensitive equality ("den" = "Đen"). Accents are stripped
 * before lower-casing so the result does not depend on the database locale.
 */
function sameText(column: AnyColumn, value: string): SQL {
  return sql`lower(${UNACCENT}(${column})) = lower(${UNACCENT}(${value}))`;
}

/** Matches the translation of the requested language only: no fallback to another language. */
function matchesSearch(db: Database, query: string, locale: Locale): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(productTranslations)
      .where(
        and(
          eq(productTranslations.productId, products.id),
          eq(productTranslations.locale, locale),
          sql`${searchDocument} @@ websearch_to_tsquery(${SEARCH_CONFIG}, ${UNACCENT}(${query}))`,
        ),
      ),
  );
}

const categoryFallback = alias(categoryTranslations, 'category_fallback');
const sportFallback = alias(sportTranslations, 'sport_fallback');

/**
 * A slug in `locale` addresses its entity; an entity with no translation in `locale` is addressed
 * by its default-language slug, which is the slug lists and filter menus show for it.
 */
function categoryIdsBySlug(db: Database, slug: string, locale: Locale) {
  const inLocale = db
    .select({ id: categoryTranslations.categoryId })
    .from(categoryTranslations)
    .where(and(eq(categoryTranslations.locale, locale), eq(categoryTranslations.slug, slug)));
  const untranslated = db
    .select({ id: categoryFallback.categoryId })
    .from(categoryFallback)
    .where(
      and(
        eq(categoryFallback.locale, DEFAULT_LOCALE),
        eq(categoryFallback.slug, slug),
        notExists(
          db
            .select({ one: sql`1` })
            .from(categoryTranslations)
            .where(
              and(
                eq(categoryTranslations.categoryId, categoryFallback.categoryId),
                eq(categoryTranslations.locale, locale),
              ),
            ),
        ),
      ),
    );
  return { inLocale, untranslated };
}

function sportIdsBySlug(db: Database, slug: string, locale: Locale) {
  const inLocale = db
    .select({ id: sportTranslations.sportId })
    .from(sportTranslations)
    .where(and(eq(sportTranslations.locale, locale), eq(sportTranslations.slug, slug)));
  const untranslated = db
    .select({ id: sportFallback.sportId })
    .from(sportFallback)
    .where(
      and(
        eq(sportFallback.locale, DEFAULT_LOCALE),
        eq(sportFallback.slug, slug),
        notExists(
          db
            .select({ one: sql`1` })
            .from(sportTranslations)
            .where(
              and(
                eq(sportTranslations.sportId, sportFallback.sportId),
                eq(sportTranslations.locale, locale),
              ),
            ),
        ),
      ),
    );
  return { inLocale, untranslated };
}

export function inCategory(db: Database, slug: string, locale: Locale): SQL | undefined {
  const { inLocale, untranslated } = categoryIdsBySlug(db, slug, locale);
  const isRoot = (column: AnyColumn): SQL | undefined =>
    or(inArray(column, inLocale), inArray(column, untranslated));
  // The tree is two levels deep: the category itself plus its direct children.
  const scope = db
    .select({ id: categories.id })
    .from(categories)
    .where(or(isRoot(categories.id), isRoot(categories.parentId)));
  return inArray(products.categoryId, scope);
}

export function inBrand(db: Database, slug: string): SQL {
  return inArray(
    products.brandId,
    db.select({ id: brands.id }).from(brands).where(eq(brands.slug, slug)),
  );
}

function hasSport(db: Database, slug: string, locale: Locale): SQL {
  const { inLocale, untranslated } = sportIdsBySlug(db, slug, locale);
  return exists(
    db
      .select({ one: sql`1` })
      .from(productSports)
      .where(
        and(
          eq(productSports.productId, products.id),
          or(
            inArray(productSports.sportId, inLocale),
            inArray(productSports.sportId, untranslated),
          ),
        ),
      ),
  );
}

/** A color is addressed by its stable code or by its label in the requested language. */
function hasColor(db: Database, color: string, locale: Locale): SQL | undefined {
  const labelMatches = exists(
    db
      .select({ one: sql`1` })
      .from(colorTranslations)
      .where(
        and(
          eq(colorTranslations.colorCode, productVariants.colorCode),
          eq(colorTranslations.locale, locale),
          sameText(colorTranslations.label, color),
        ),
      ),
  );
  return or(sameText(productVariants.colorCode, color), labelMatches);
}

function variantsOfProduct(db: Database, ...conditions: readonly (SQL | undefined)[]) {
  return db
    .select({ one: sql`1` })
    .from(productVariants)
    .where(and(eq(productVariants.productId, products.id), ...conditions));
}

/**
 * One EXISTS for every variant-level filter so they apply to the SAME variant
 * (size 42 AND black AND under 2M), without duplicating product rows.
 *
 * A product without variants is priced by its base price, so a price-only
 * filter falls back to `base_price` for it (size/color can never match it).
 */
function hasMatchingVariant(db: Database, filters: LocalizedProductFilters): SQL | undefined {
  const { size, color, minPrice, maxPrice, locale } = filters;
  const attributeConditions = [
    size === undefined ? undefined : sameText(productVariants.size, size),
    color === undefined ? undefined : hasColor(db, color, locale),
  ];
  const priceConditions = [
    minPrice === undefined ? undefined : gte(effectiveVariantPrice, minPrice),
    maxPrice === undefined ? undefined : lte(effectiveVariantPrice, maxPrice),
  ];
  const hasAttributeFilter = attributeConditions.some((condition) => condition !== undefined);
  const hasPriceFilter = priceConditions.some((condition) => condition !== undefined);
  if (!hasAttributeFilter && !hasPriceFilter) {
    return undefined;
  }

  const matchingVariant = exists(variantsOfProduct(db, ...attributeConditions, ...priceConditions));
  if (hasAttributeFilter) {
    return matchingVariant;
  }
  return or(
    matchingVariant,
    and(
      notExists(variantsOfProduct(db)),
      minPrice === undefined ? undefined : gte(products.basePrice, minPrice),
      maxPrice === undefined ? undefined : lte(products.basePrice, maxPrice),
    ),
  );
}

/**
 * WHERE clause for the public product list: active products matching every given filter.
 * Slugs (category, sport) and the search text are evaluated in `filters.locale`.
 */
export function buildProductConditions(
  db: Database,
  filters: LocalizedProductFilters,
): SQL | undefined {
  const { locale } = filters;
  return and(
    eq(products.status, PUBLIC_PRODUCT_STATUS),
    filters.gender === undefined ? undefined : eq(products.gender, filters.gender),
    filters.brand === undefined ? undefined : inBrand(db, filters.brand),
    filters.category === undefined ? undefined : inCategory(db, filters.category, locale),
    filters.sport === undefined ? undefined : hasSport(db, filters.sport, locale),
    hasMatchingVariant(db, filters),
    filters.search === undefined ? undefined : matchesSearch(db, filters.search, locale),
  );
}
