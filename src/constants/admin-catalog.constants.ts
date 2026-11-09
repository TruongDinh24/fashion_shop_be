/** Constants of the admin catalog attribute APIs: brands, categories, sports, colors, options. */

export const ADMIN_CATALOG_LIMITS = Object.freeze({
  NAME_MAX: 200,
  COLOR_LABEL_MAX: 100,
  /** Upper bound of a PostgreSQL `integer` column. */
  INT_MAX: 2_147_483_647,
} as const);

/** `#RRGGBB`, stored upper-case. */
export const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** URL parameter names: brands, categories and sports use `:id`, colors use `:code`. */
export const ADMIN_CATALOG_PARAMS = Object.freeze({
  ID: 'id',
  CODE: 'code',
} as const);

/** Keys of the `data` object of the admin attribute responses. */
export const ADMIN_CATALOG_RESPONSE_KEYS = Object.freeze({
  ITEMS: 'items',
  BRAND: 'brand',
  CATEGORY: 'category',
  SPORT: 'sport',
  COLOR: 'color',
} as const);

/** Unique constraints translated into specific 409 responses. */
export const CATALOG_UNIQUE_CONSTRAINTS = Object.freeze({
  BRAND_SLUG: 'brands_slug_unique',
  CATEGORY_SLUG: 'category_translations_locale_slug_unique',
  SPORT_SLUG: 'sport_translations_locale_slug_unique',
  COLOR_CODE: 'colors_pkey',
} as const);

/** What still refers to an entity that cannot be deleted (the `path` of an in-use detail). */
export const IN_USE_PATHS = Object.freeze({
  PRODUCTS: 'products',
  CHILDREN: 'children',
  VARIANTS: 'variants',
} as const);

export const IN_USE_DETAIL_CODE = 'in_use';
export const PARENT_INVALID_DETAIL_CODE = 'parent_invalid';
export const CODE_IMMUTABLE_DETAIL_CODE = 'immutable';

/** Body fields named in 422 details. */
export const ADMIN_CATALOG_FIELDS = Object.freeze({
  PARENT_ID: 'parentId',
  CODE: 'code',
  TRANSLATIONS: 'translations',
  LABELS: 'labels',
} as const);

export const ADMIN_CATALOG_MESSAGES = Object.freeze({
  BRAND_SLUG_TAKEN: 'This slug is already used by another brand',
  CATEGORY_SLUG_TAKEN: 'This slug is already used by another category in that language',
  SPORT_SLUG_TAKEN: 'This slug is already used by another sport in that language',
  COLOR_CODE_TAKEN: 'A color with this code already exists',
  BRAND_IN_USE: 'This brand is used by products and cannot be deleted',
  CATEGORY_IN_USE: 'This category has products or sub-categories and cannot be deleted',
  SPORT_IN_USE: 'This sport is used by products and cannot be deleted',
  COLOR_IN_USE: 'This color is used by product variants and cannot be deleted',
  COLOR_CODE_IMMUTABLE: 'A color code cannot be changed because variants refer to it',
  CATEGORY_PARENT_INVALID: 'The parent category is not valid',
  PARENT_NOT_FOUND: 'Unknown parent category id',
  PARENT_IS_SELF: 'A category cannot be its own parent',
  PARENT_NOT_TOP_LEVEL: 'Only a top-level category can be a parent (the tree has two levels)',
  CATEGORY_HAS_CHILDREN: 'A category that has sub-categories cannot become a sub-category',
  EMPTY_UPDATE: 'Provide at least one field to update',
  EMPTY_TRANSLATION_UPDATE: 'Provide at least one translation field to update',
} as const);
