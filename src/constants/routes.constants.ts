/** API versioning and route paths. */
export const API_VERSION = 'v1';

export const API_PREFIX = `/api/${API_VERSION}`;

export const ROUTES = Object.freeze({
  HEALTH: {
    BASE: '/health',
    LIVE: '/live',
    READY: '/ready',
  },
  AUTH: {
    BASE: '/auth',
    REGISTER: '/register',
    LOGIN: '/login',
    ME: '/me',
  },
  PRODUCTS: {
    BASE: '/products',
    LIST: '/',
    DETAIL: '/:slug',
  },
  CATALOG: {
    BASE: '/catalog',
    FILTERS: '/filters',
  },
  ADMIN_PRODUCTS: {
    BASE: '/admin/products',
    COLLECTION: '/',
    ITEM: '/:id',
    /** Excel bulk import; mounted before ITEM so `import` is never read as an id. */
    IMPORT: '/import',
    IMPORT_TEMPLATE: '/import/template',
  },
  ADMIN_UPLOADS: {
    BASE: '/admin/uploads',
    PRODUCT_IMAGES: '/product-images',
    PRODUCT_IMAGES_BATCH: '/product-images/batch',
  },
  ADMIN_BRANDS: {
    BASE: '/admin/brands',
    COLLECTION: '/',
    ITEM: '/:id',
  },
  ADMIN_CATEGORIES: {
    BASE: '/admin/categories',
    COLLECTION: '/',
    ITEM: '/:id',
  },
  ADMIN_SPORTS: {
    BASE: '/admin/sports',
    COLLECTION: '/',
    ITEM: '/:id',
  },
  /** Colors are addressed by their stable code (`black`), not by an id. */
  ADMIN_COLORS: {
    BASE: '/admin/colors',
    COLLECTION: '/',
    ITEM: '/:code',
  },
  ADMIN_CATALOG: {
    BASE: '/admin/catalog',
    OPTIONS: '/options',
  },
  /** Orders of the signed-in customer, addressed by their public code (`FS251110-7KQ2XM`). */
  ORDERS: {
    BASE: '/orders',
    COLLECTION: '/',
    ITEM: '/:code',
  },
  /** Server-side cart of the signed-in customer; lines are addressed by variant sku. */
  CART: {
    BASE: '/cart',
    COLLECTION: '/',
    ITEMS: '/items',
    ITEM: '/items/:sku',
    MERGE: '/merge',
  },
  ADMIN_ORDERS: {
    BASE: '/admin/orders',
    COLLECTION: '/',
    ITEM: '/:code',
    STATUS: '/:code/status',
  },
} as const);
