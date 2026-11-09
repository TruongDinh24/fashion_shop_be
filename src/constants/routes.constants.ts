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
} as const);
