/** Constants of the order APIs (customer checkout and history, admin order management). */
import type { UserRole } from './auth.constants.js';

/** Lifecycle of an order. There is no payment step: an admin delivers and settles manually. */
export const ORDER_STATUSES = Object.freeze([
  'pending',
  'confirmed',
  'shipping',
  'delivered',
  'cancelled',
] as const);
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Status of a freshly placed order. Pending orders never expire on their own. */
export const INITIAL_ORDER_STATUS: OrderStatus = 'pending';

/** Moving an order into this status puts its items back into stock (exactly once). */
export const CANCELLED_ORDER_STATUS: OrderStatus = 'cancelled';

/**
 * Allowed status changes (admin only; customers cannot cancel). `delivered` and `cancelled`
 * are terminal.
 */
export const ORDER_STATUS_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> =
  Object.freeze({
    pending: Object.freeze(['confirmed', 'cancelled'] as const),
    confirmed: Object.freeze(['shipping', 'cancelled'] as const),
    shipping: Object.freeze(['delivered'] as const),
    delivered: Object.freeze([] as const),
    cancelled: Object.freeze([] as const),
  });

/** Shipping is free for now; the column exists so a fee can be introduced later. */
export const ORDER_SHIPPING_FEE = 0;

export const ORDER_LIMITS = Object.freeze({
  MIN_LINES: 1,
  MAX_LINES: 50,
  MIN_QUANTITY: 1,
  MAX_QUANTITY: 99,
  RECIPIENT_NAME_MAX: 100,
  PHONE_MAX: 20,
  ADDRESS_LINE_MAX: 255,
  AREA_NAME_MAX: 100,
  NOTE_MAX: 500,
  SEARCH_MAX: 100,
  CODE_MAX: 32,
} as const);

/**
 * Public order code: PREFIX + yyMMdd (shop time zone) + SEPARATOR + RANDOM_LENGTH characters
 * from ALPHABET (base32 without 0/O/1/I), e.g. `FS251110-7KQ2XM`. A clash with an existing
 * code is retried with a new random part, at most MAX_ATTEMPTS times.
 */
export const ORDER_CODE = Object.freeze({
  PREFIX: 'FS',
  SEPARATOR: '-',
  ALPHABET: '23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
  RANDOM_LENGTH: 6,
  MAX_ATTEMPTS: 5,
  TIME_ZONE: 'Asia/Ho_Chi_Minh',
  DATE_LOCALE: 'en-US',
  DATE_PART_DIGITS: '2-digit',
  /** Order of the date parts in the code: yy, MM, dd. */
  DATE_PART_TYPES: Object.freeze(['year', 'month', 'day'] as const),
} as const);

/** Shape of an order code (checked after upper-casing the input). */
export const ORDER_CODE_PATTERN = /^FS\d{6}-[2-9A-HJ-NP-Z]{6}$/;

/** Vietnamese mobile/landline: 0, 84 or +84 followed by 9 digits starting with 2,3,5,7,8 or 9. */
export const VN_PHONE_PATTERN = /^(?:\+84|84|0)[235789]\d{8}$/;

/** Spaces, dots and dashes people type inside phone numbers; removed before validation. */
export const PHONE_SEPARATORS = /[\s.-]/g;
export const NO_SEPARATOR = '';

/** Role that may manage orders. Assigned with SQL, never through the API. */
export const ORDERS_ADMIN_ROLE: UserRole = 'admin';

/** Query-string parameter names of the order list endpoints. */
export const ORDER_QUERY_PARAMS = Object.freeze({
  PAGE: 'page',
  LIMIT: 'limit',
  STATUS: 'status',
  SEARCH: 'q',
  FROM: 'from',
  TO: 'to',
  SORT: 'sort',
} as const);

/** URL parameter name of /orders/:code and /admin/orders/:code. */
export const ORDER_CODE_PARAM = 'code';

/** Orderings of the admin list. `newest` is the default. */
export const ADMIN_ORDER_SORTS = Object.freeze([
  'newest',
  'oldest',
  'total_desc',
  'total_asc',
] as const);
export type AdminOrderSort = (typeof ADMIN_ORDER_SORTS)[number];
export const DEFAULT_ADMIN_ORDER_SORT: AdminOrderSort = 'newest';

/** Named constraints of the order tables that the code reacts to. */
export const ORDER_CONSTRAINTS = Object.freeze({
  CODE_UNIQUE: 'orders_code_unique',
  CLIENT_REQUEST_UNIQUE: 'orders_user_client_request_unique',
  ITEM_SKU_UNIQUE: 'order_items_order_sku_unique',
} as const);

/** Body fields named in error-detail paths (`items.2.quantity`). */
export const ORDER_FIELDS = Object.freeze({
  ITEMS: 'items',
  SKU: 'sku',
  QUANTITY: 'quantity',
  STATUS: 'status',
  FROM: 'from',
} as const);

/** `code` of an individual error detail. */
export const ORDER_DETAIL_CODES = Object.freeze({
  DUPLICATE_ITEM: 'duplicate_item',
  ITEM_UNAVAILABLE: 'item_unavailable',
  INSUFFICIENT_STOCK: 'insufficient_stock',
  CURRENCY_MISMATCH: 'currency_mismatch',
  TRANSITION_INVALID: 'transition_invalid',
} as const);

export const ORDER_MESSAGES = Object.freeze({
  ORDER_NOT_FOUND: 'Order not found',
  ITEM_UNAVAILABLE: 'Some items are not available for sale',
  ITEM_UNAVAILABLE_LINE: 'This product variant does not exist or is not for sale',
  INSUFFICIENT_STOCK: 'Not enough stock for some items',
  INSUFFICIENT_STOCK_LINE: 'The requested quantity exceeds the available stock',
  CURRENCY_MISMATCH: 'All items of an order must be priced in the same currency',
  CURRENCY_MISMATCH_LINE: 'This item is priced in a different currency',
  STATUS_TRANSITION_INVALID: 'The order cannot move to the requested status',
  DUPLICATE_SKU: 'Duplicate sku in the order; combine the quantities into one line',
  PHONE_INVALID: 'Enter a valid Vietnamese phone number',
  DATE_RANGE_INVALID: 'from must not be later than to',
  CODE_GENERATION_FAILED: 'Could not generate a unique order code',
  AMOUNT_OUT_OF_RANGE: 'The order amount exceeds the supported range',
} as const);
