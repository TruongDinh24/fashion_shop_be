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
import { CATALOG_SEARCH, PUBLIC_PRODUCT_STATUS } from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  categories,
  colors,
  productSports,
  productVariants,
  products,
  sports,
} from '../../db/schema/index.js';
import type { ProductFilters } from './products.types.js';

/** Price a shopper pays for a variant: its own price, else the product's base price. */
export const effectiveVariantPrice = sql<number>`coalesce(${productVariants.price}, ${products.basePrice})`;

const SEARCH_CONFIG = sql.raw(`'${CATALOG_SEARCH.CONFIG}'::regconfig`);
const UNACCENT = sql.raw(CATALOG_SEARCH.UNACCENT_FUNCTION);

/**
 * Must stay textually equivalent to the expression of `products_search_idx` (migration 0007) or
 * PostgreSQL will not use the GIN index.
 */
const searchDocument = sql`to_tsvector(${SEARCH_CONFIG}, ${UNACCENT}(${products.name} || ' ' || ${products.description}))`;

/**
 * Case- and accent-insensitive equality ("den" = "Đen"). Accents are stripped
 * before lower-casing so the result does not depend on the database locale.
 */
function sameText(column: AnyColumn, value: string): SQL {
  return sql`lower(${UNACCENT}(${column})) = lower(${UNACCENT}(${value}))`;
}

function matchesSearch(query: string): SQL {
  return sql`${searchDocument} @@ websearch_to_tsquery(${SEARCH_CONFIG}, ${UNACCENT}(${query}))`;
}

export function inCategory(db: Database, slug: string): SQL | undefined {
  const root = db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug));
  // The tree is two levels deep: the category itself plus its direct children.
  const scope = db
    .select({ id: categories.id })
    .from(categories)
    .where(or(inArray(categories.id, root), inArray(categories.parentId, root)));
  return inArray(products.categoryId, scope);
}

export function inBrand(db: Database, slug: string): SQL {
  return inArray(
    products.brandId,
    db.select({ id: brands.id }).from(brands).where(eq(brands.slug, slug)),
  );
}

function hasSport(db: Database, slug: string): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(productSports)
      .innerJoin(sports, eq(sports.id, productSports.sportId))
      .where(and(eq(productSports.productId, products.id), eq(sports.slug, slug))),
  );
}

/** A color is addressed by its stable code or by its label, case/accent-insensitive. */
function hasColor(db: Database, color: string): SQL | undefined {
  const labelMatches = exists(
    db
      .select({ one: sql`1` })
      .from(colors)
      .where(and(eq(colors.code, productVariants.colorCode), sameText(colors.label, color))),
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
function hasMatchingVariant(db: Database, filters: ProductFilters): SQL | undefined {
  const { size, color, minPrice, maxPrice } = filters;
  const attributeConditions = [
    size === undefined ? undefined : sameText(productVariants.size, size),
    color === undefined ? undefined : hasColor(db, color),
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

/** WHERE clause for the public product list: active products matching every given filter. */
export function buildProductConditions(db: Database, filters: ProductFilters): SQL | undefined {
  return and(
    eq(products.status, PUBLIC_PRODUCT_STATUS),
    filters.gender === undefined ? undefined : eq(products.gender, filters.gender),
    filters.brand === undefined ? undefined : inBrand(db, filters.brand),
    filters.category === undefined ? undefined : inCategory(db, filters.category),
    filters.sport === undefined ? undefined : hasSport(db, filters.sport),
    hasMatchingVariant(db, filters),
    filters.search === undefined ? undefined : matchesSearch(filters.search),
  );
}
