/** Constants of the server-side cart (`/api/v1/cart`). */
import { DEFAULT_CURRENCY } from './catalog.constants.js';
import { ORDER_LIMITS } from './orders.constants.js';

/** A cart holds what one checkout can take: same line and quantity limits as an order. */
export const CART_LIMITS = Object.freeze({
  MIN_LINES: ORDER_LIMITS.MIN_LINES,
  MAX_LINES: ORDER_LIMITS.MAX_LINES,
  MIN_QUANTITY: ORDER_LIMITS.MIN_QUANTITY,
  MAX_QUANTITY: ORDER_LIMITS.MAX_QUANTITY,
} as const);

export const CART_DEFAULT_CURRENCY = DEFAULT_CURRENCY;

/** Named constraints of `cart_items`. */
export const CART_CONSTRAINTS = Object.freeze({
  USER_SKU_UNIQUE: 'cart_items_user_sku_unique',
  QUANTITY_RANGE: 'cart_items_quantity_range',
} as const);

export const CART_LINE_STATUS = Object.freeze({
  OK: 'ok',
  OUT_OF_STOCK: 'out_of_stock',
  INSUFFICIENT_STOCK: 'insufficient_stock',
  UNAVAILABLE: 'unavailable',
} as const);
export type CartLineStatus = (typeof CART_LINE_STATUS)[keyof typeof CART_LINE_STATUS];

/** Why a line of a merge was not stored. */
export const CART_SKIP_REASON = Object.freeze({
  UNAVAILABLE: 'unavailable',
  OUT_OF_STOCK: 'out_of_stock',
  LINE_LIMIT: 'line_limit',
} as const);
export type CartSkipReason = (typeof CART_SKIP_REASON)[keyof typeof CART_SKIP_REASON];

/** `add` increases the stored quantity, `set` replaces it. */
export const CART_QUANTITY_MODES = Object.freeze({
  ADD: 'add',
  SET: 'set',
} as const);
export type CartQuantityMode = (typeof CART_QUANTITY_MODES)[keyof typeof CART_QUANTITY_MODES];

/** Body/param fields named in error-detail paths. */
export const CART_FIELDS = Object.freeze({
  ITEMS: 'items',
  SKU: 'sku',
  QUANTITY: 'quantity',
} as const);

/** `code` of an individual error detail. */
export const CART_DETAIL_CODES = Object.freeze({
  ITEM_UNAVAILABLE: 'item_unavailable',
  QUANTITY_LIMIT: 'quantity_limit',
  INSUFFICIENT_STOCK: 'insufficient_stock',
  LINE_LIMIT: 'line_limit',
  DUPLICATE_ITEM: 'duplicate_item',
} as const);

export const CART_MESSAGES = Object.freeze({
  ITEM_UNAVAILABLE: 'This product variant does not exist or is not for sale',
  QUANTITY_LIMIT: `A cart line cannot hold more than ${String(CART_LIMITS.MAX_QUANTITY)} items`,
  INSUFFICIENT_STOCK: 'The requested quantity exceeds the available stock',
  LINE_LIMIT: `A cart cannot hold more than ${String(CART_LIMITS.MAX_LINES)} different items`,
  ITEM_NOT_FOUND: 'This item is not in the cart',
  DUPLICATE_SKU: 'Duplicate sku in the cart; combine the quantities into one line',
} as const);
