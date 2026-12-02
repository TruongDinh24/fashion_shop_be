/** Shared helpers of the cart integration tests: paths, calls, fixture skus and bulk rows. */
import request from 'supertest';
import { API_PREFIX, ROUTES } from '../../src/constants/routes.constants.js';
import type { CartView } from '../../src/modules/cart/cart.types.js';
import type { AdminTestContext } from './admin-test-context.js';
import { COLOR_CODES, PRODUCT_SLUGS } from './catalog-fixtures.js';

export const CART_PATH = `${API_PREFIX}${ROUTES.CART.BASE}`;
export const CART_ITEMS_PATH = `${CART_PATH}${ROUTES.CART.ITEMS}`;
export const CART_MERGE_PATH = `${CART_PATH}${ROUTES.CART.MERGE}`;

/** Running shoe 41/black: stock 5, base price. */
export const SHOE_SKU = `${PRODUCT_SLUGS.RUNNING_SHOE}-41-${COLOR_CODES.BLACK}`;
export const SHOE_STOCK = 5;
export const SHOE_PRICE = 1_500_000;
/** Running shoe 42/black: stock 0. */
export const SOLD_OUT_SKU = `${PRODUCT_SLUGS.RUNNING_SHOE}-42-${COLOR_CODES.BLACK}`;
/** Running shoe 42/white: stock 3, price override 1_800_000. */
export const SHOE_WHITE_SKU = `${PRODUCT_SLUGS.RUNNING_SHOE}-42-${COLOR_CODES.WHITE}`;
export const SHOE_WHITE_STOCK = 3;
export const SHOE_WHITE_PRICE = 1_800_000;
/** Gym tee S/black: stock 10. */
export const TEE_SKU = `${PRODUCT_SLUGS.GYM_TEE}-S-${COLOR_CODES.BLACK}`;
export const TEE_STOCK = 10;
export const DRAFT_SKU = `${PRODUCT_SLUGS.DRAFT}-42-${COLOR_CODES.BLACK}`;

const BULK_PREFIX = 'BULK-';
const BULK_STOCK = 10;

export interface CartBody {
  readonly success: true;
  readonly data: CartView;
}

export interface CartErrorBody {
  readonly success: false;
  readonly error: {
    readonly code: string;
    readonly details?: readonly {
      readonly path: string;
      readonly code?: string;
      readonly context?: Readonly<Record<string, number>>;
    }[];
  };
}

export function bulkSku(index: number): string {
  return `${BULK_PREFIX}${String(index)}`;
}

export function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

export function cartApi(context: AdminTestContext) {
  const app = () => context.testApp.app;
  return {
    get: (token: string) => request(app()).get(CART_PATH).set(bearer(token)),
    add: (token: string, sku: string, quantity: number) =>
      request(app()).post(CART_ITEMS_PATH).set(bearer(token)).send({ sku, quantity }),
    set: (token: string, sku: string, quantity: number) =>
      request(app())
        .patch(`${CART_ITEMS_PATH}/${encodeURIComponent(sku)}`)
        .set(bearer(token))
        .send({ quantity }),
    remove: (token: string, sku: string) =>
      request(app())
        .delete(`${CART_ITEMS_PATH}/${encodeURIComponent(sku)}`)
        .set(bearer(token)),
    clear: (token: string) => request(app()).delete(CART_PATH).set(bearer(token)),
    merge: (token: string, items: readonly { sku: string; quantity: number }[]) =>
      request(app()).post(CART_MERGE_PATH).set(bearer(token)).send({ items }),
  };
}

/** `count` extra sellable variants (BULK-1..BULK-count, stock 10) on the running shoe. */
export async function insertBulkVariants(context: AdminTestContext, count: number): Promise<void> {
  const productId = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
  await context.testApp.pool.query(
    `INSERT INTO product_variants (product_id, sku, size, color_code, stock_quantity)
     SELECT $1, $2 || n, 'B' || n, $3, $4 FROM generate_series(1, $5) AS n`,
    [productId, BULK_PREFIX, COLOR_CODES.BLACK, BULK_STOCK, count],
  );
}

/** Put BULK-1..BULK-count straight into a user's cart (quantity 1 each), bypassing the API. */
export async function fillCart(
  context: AdminTestContext,
  userId: string,
  count: number,
): Promise<void> {
  await context.testApp.pool.query(
    `INSERT INTO cart_items (user_id, sku, quantity)
     SELECT $1, $2 || n, 1 FROM generate_series(1, $3) AS n`,
    [userId, BULK_PREFIX, count],
  );
}

export async function setStock(
  context: AdminTestContext,
  sku: string,
  stock: number,
): Promise<void> {
  await context.testApp.pool.query(
    'UPDATE product_variants SET stock_quantity = $2 WHERE sku = $1',
    [sku, stock],
  );
}
