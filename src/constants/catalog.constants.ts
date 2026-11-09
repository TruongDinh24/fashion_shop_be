/** Product catalog constants (read-only product APIs). */

export const PRODUCT_STATUSES = Object.freeze(['draft', 'active', 'archived'] as const);
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** Only products with this status are visible through the public API. */
export const PUBLIC_PRODUCT_STATUS: ProductStatus = 'active';

export const DEFAULT_PRODUCT_STATUS: ProductStatus = 'draft';

export const PRODUCT_GENDERS = Object.freeze(['men', 'women', 'unisex', 'kids'] as const);
export type ProductGender = (typeof PRODUCT_GENDERS)[number];

export const PRODUCT_SORTS = Object.freeze(['newest', 'price_asc', 'price_desc'] as const);
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const DEFAULT_PRODUCT_SORT: ProductSort = 'newest';

/**
 * Languages the catalog is translated into. Add a language here (and a translation
 * row per product/category/sport/color) to support it; no schema change is needed
 * beyond the `locale` enum migration.
 */
export const LOCALES = Object.freeze(['vi', 'en'] as const);
export type Locale = (typeof LOCALES)[number];

/**
 * Every product/category/sport has a translation in this locale (the others are
 * optional). It is also what a missing translation falls back to.
 */
export const DEFAULT_LOCALE: Locale = 'vi';

/** Prices are stored as whole VND (no minor unit). */
export const DEFAULT_CURRENCY = 'VND';
export const CURRENCY_CODE_LENGTH = 3;

export const PAGINATION = Object.freeze({
  FIRST_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
} as const);

/** Length limits applied to catalog query parameters and columns. */
export const CATALOG_LIMITS = Object.freeze({
  SLUG_MAX: 120,
  SEARCH_MAX: 100,
  SIZE_MAX: 20,
  COLOR_MAX: 50,
  PRICE_MIN: 0,
  /** Upper bound of a PostgreSQL `integer` column. */
  PRICE_MAX: 2_147_483_647,
} as const);

/** Lower-case words separated by single dashes, e.g. `giay-chay-bo-nam`. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Full-text search setup. The `simple` configuration does no stemming, which
 * suits Vietnamese; accents are removed by `immutable_unaccent` so that
 * "giay" matches "giày". The same expression is used by the GIN index, which lives on
 * `product_translations` (one searchable document per product per language).
 */
export const CATALOG_SEARCH = Object.freeze({
  CONFIG: 'simple',
  UNACCENT_FUNCTION: 'immutable_unaccent',
  INDEX_NAME: 'product_translations_search_idx',
  /** Index of the pre-translation schema (migration 0003); dropped by migration 0004. */
  LEGACY_INDEX_NAME: 'products_search_idx',
} as const);

/** Query-string parameter names of GET /products and GET /products/:slug. */
export const PRODUCT_QUERY_PARAMS = Object.freeze({
  LANG: 'lang',
  PAGE: 'page',
  LIMIT: 'limit',
  CATEGORY: 'category',
  BRAND: 'brand',
  SPORT: 'sport',
  GENDER: 'gender',
  SIZE: 'size',
  COLOR: 'color',
  MIN_PRICE: 'minPrice',
  MAX_PRICE: 'maxPrice',
  SEARCH: 'q',
  SORT: 'sort',
} as const);

/** URL parameter name of GET /products/:slug. */
export const PRODUCT_SLUG_PARAM = 'slug';

/** Apparel sizes from smallest to largest, upper-case. */
export const APPAREL_SIZE_ORDER: readonly string[] = Object.freeze([
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'XXXL',
]);

/** A size that is a plain number, e.g. `42` or `8.5`. */
export const NUMERIC_SIZE_PATTERN = /^\d+(?:\.\d+)?$/;

/** Size filter order: numeric sizes first, then apparel sizes, then every other label. */
export const SIZE_GROUP = Object.freeze({ NUMERIC: 0, APPAREL: 1, OTHER: 2 } as const);
export type SizeGroup = (typeof SIZE_GROUP)[keyof typeof SIZE_GROUP];
