/** Constants of the admin product management API (create / read / update / archive). */
import type { Locale, ProductStatus } from './catalog.constants.js';

export const ADMIN_PRODUCT_LIMITS = Object.freeze({
  NAME_MAX: 200,
  DESCRIPTION_MAX: 5000,
  SKU_MAX: 64,
  IMAGE_URL_MAX: 2048,
  IMAGE_ALT_MAX: 255,
  SEARCH_MAX: 100,
  MAX_VARIANTS: 200,
  MAX_IMAGES: 50,
  MAX_SPORTS: 20,
  /** Upper bound of a PostgreSQL `integer` column. */
  INT_MAX: 2_147_483_647,
} as const);

/** Orderings of the admin list. `newest` is the default. */
export const ADMIN_PRODUCT_SORTS = Object.freeze(['newest', 'oldest', 'updated', 'name'] as const);
export type AdminProductSort = (typeof ADMIN_PRODUCT_SORTS)[number];

export const DEFAULT_ADMIN_PRODUCT_SORT: AdminProductSort = 'newest';

/** Query-string parameter names of GET /admin/products. */
export const ADMIN_PRODUCT_QUERY_PARAMS = Object.freeze({
  LANG: 'lang',
  PAGE: 'page',
  LIMIT: 'limit',
  STATUS: 'status',
  SEARCH: 'q',
  BRAND: 'brand',
  CATEGORY: 'category',
  SORT: 'sort',
} as const);

/** URL parameter name of /admin/products/:id. */
export const ADMIN_PRODUCT_ID_PARAM = 'id';

/** Role that may manage the catalog. Assigned with SQL, never through the API. */
export const CATALOG_ADMIN_ROLE = 'admin';

/** Texts of `npm run admin:hash` (prints the scrypt hash to paste into the admin INSERT). */
export const ADMIN_HASH_SCRIPT = Object.freeze({
  USAGE:
    "Usage: npm run admin:hash -- '<password>'   (or pipe the password: echo '<password>' | npm run admin:hash)",
  PASSWORD_LENGTH: 'The password must be between 8 and 128 characters long.',
  FAILED: 'Could not hash the password.',
} as const);

/** The optional second language shown next to the default one in the admin editing view. */
export const SECONDARY_LOCALE: Locale = 'en';

/** Text used when a left-joined name is missing (a category without a default translation). */
export const NO_TEXT = '';

/** Soft delete: DELETE /admin/products/:id moves a product to this status. */
export const ARCHIVED_PRODUCT_STATUS: ProductStatus = 'archived';

/**
 * An image is either an absolute http(s) URL or a relative path under the image store
 * (`products/aero-1/1.jpg`). Other schemes (`javascript:`, `data:`) are rejected.
 */
export const IMAGE_REFERENCE_PATTERN = /^(?:https?:\/\/\S+|[A-Za-z0-9][A-Za-z0-9._/-]*)$/;

/** Slug generation: strip accents, map the Vietnamese stroke-d, keep [a-z0-9] runs. */
export const SLUG_RULES = Object.freeze({
  NORMALIZATION_FORM: 'NFD',
  COMBINING_MARKS: /[̀-ͯ]/g,
  STROKE_D: /[đĐ]/g,
  PLAIN_D: 'd',
  NON_ALPHANUMERIC_RUN: /[^a-z0-9]+/g,
  EDGE_SEPARATORS: /^-+|-+$/g,
  SEPARATOR: '-',
  FIRST_SUFFIX: 2,
  /** Leaves room under the 120-character column limit for a `-NN` collision suffix. */
  BASE_MAX_LENGTH: 100,
} as const);

/** Backslash-escape of the characters that are special in a SQL LIKE pattern. */
export const LIKE_ESCAPE = Object.freeze({
  SPECIAL_CHARACTERS: /[\\%_]/g,
  REPLACEMENT: '\\$&',
  WILDCARD: '%',
} as const);

/** Unique constraints translated into specific 409 responses. */
export const UNIQUE_CONSTRAINTS = Object.freeze({
  PRODUCT_SLUG: 'product_translations_locale_slug_unique',
  VARIANT_SKU: 'product_variants_sku_unique',
  VARIANT_COMBINATION: 'product_variants_product_size_color_unique',
} as const);

/** Body fields that reference other catalog entities (used in 422 error details). */
export const REFERENCE_FIELDS = Object.freeze({
  BRAND: 'brand',
  CATEGORY: 'category',
  SPORTS: 'sports',
  VARIANTS: 'variants',
  IMAGES: 'images',
  VARIANT_COLOR: 'color',
  IMAGE_VARIANT: 'variantSku',
  TRANSLATIONS: 'translations',
} as const);

export const REFERENCE_ERROR_CODE = 'reference_not_found';
export const MISSING_TRANSLATION_NAME_CODE = 'name_required';
export const DUPLICATE_ITEM_CODE = 'duplicate_item';
export const EMPTY_SLUG_CODE = 'slug_not_derivable';

export const ADMIN_PRODUCT_MESSAGES = Object.freeze({
  UNKNOWN_BRAND: 'Unknown brand slug',
  UNKNOWN_CATEGORY: 'Unknown category slug',
  UNKNOWN_SPORT: 'Unknown sport slug',
  UNKNOWN_COLOR: 'Unknown color code',
  UNKNOWN_IMAGE_VARIANT: 'Image refers to a variant sku that the product does not have',
  NAME_REQUIRED_FOR_NEW_TRANSLATION: 'A new translation needs a name',
  DUPLICATE_SKU: 'Duplicate sku in the request',
  DUPLICATE_VARIANT_COMBINATION: 'Duplicate size and color combination in the request',
  DUPLICATE_SPORT: 'Duplicate sport in the request',
  SLUG_NOT_DERIVABLE: 'A slug cannot be derived from this name; provide one explicitly',
  EMPTY_UPDATE: 'Provide at least one field to update',
  EMPTY_TRANSLATION_UPDATE: 'Provide at least one translation field to update',
  REFERENCE_NOT_FOUND: 'A referenced catalog entity does not exist',
  PRODUCT_SLUG_TAKEN: 'This slug is already used by another product in that language',
  SKU_ALREADY_EXISTS: 'This sku is already used by another variant',
  VARIANT_COMBINATION_TAKEN: 'This product already has a variant with that size and color',
} as const);
