import { CART_LIMITS, CART_MESSAGES, CART_QUANTITY_MODES } from '../../constants/cart.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { NotFoundError } from '../../lib/errors/http-errors.js';
import type { AddItemInput } from './cart.schemas.js';
import type { CartRepository, CartStore } from './cart.repository.js';
import { buildCartView, planMerge, resolveQuantity } from './cart.rules.js';
import type { CartView, MergeResult, StoredLine } from './cart.types.js';

export interface AddedItem {
  readonly cart: CartView;
  /** `true` when the sku had no line yet, `false` when an existing line grew. */
  readonly created: boolean;
}

export interface CartService {
  get(userId: string): Promise<CartView>;
  addItem(userId: string, input: AddItemInput): Promise<AddedItem>;
  setQuantity(userId: string, sku: string, quantity: number): Promise<CartView>;
  removeItem(userId: string, sku: string): Promise<CartView>;
  clear(userId: string): Promise<void>;
  /** Hand a guest cart to the account: idempotent, never lowers a stored line. */
  merge(userId: string, items: readonly StoredLine[]): Promise<MergeResult>;
}

export interface CartServiceDependencies {
  readonly cart: CartRepository;
}

export function cartItemNotFound(): NotFoundError {
  return new NotFoundError({
    code: ERROR_CODES.CART_ITEM_NOT_FOUND,
    message: CART_MESSAGES.ITEM_NOT_FOUND,
  });
}

/** The cart as the customer sees it: stored lines read against the live catalog. */
export async function readCartView(store: CartStore): Promise<CartView> {
  const lines = await store.listLines();
  const catalog = await store.loadCatalog(lines.map((line) => line.sku));
  return buildCartView(lines, catalog);
}

export function createCartService(deps: CartServiceDependencies): CartService {
  const { cart } = deps;

  return {
    get: (userId) => readCartView(cart.open(userId)),

    addItem: (userId, { sku, quantity }) =>
      cart.withLock(userId, async (store) => {
        const lines = await store.listLines();
        const current = lines.find((line) => line.sku === sku)?.quantity;
        const catalog = await store.loadCatalog([sku]);
        const next = resolveQuantity({
          catalog: catalog.get(sku),
          current,
          requested: quantity,
          mode: CART_QUANTITY_MODES.ADD,
          lineCount: lines.length,
        });
        await store.setQuantity(sku, next);
        return { cart: await readCartView(store), created: current === undefined };
      }),

    setQuantity: (userId, sku, quantity) =>
      cart.withLock(userId, async (store) => {
        const lines = await store.listLines();
        const current = lines.find((line) => line.sku === sku)?.quantity;
        if (current === undefined) {
          throw cartItemNotFound();
        }
        const catalog = await store.loadCatalog([sku]);
        const next = resolveQuantity({
          catalog: catalog.get(sku),
          current,
          requested: quantity,
          mode: CART_QUANTITY_MODES.SET,
          lineCount: lines.length,
        });
        await store.setQuantity(sku, next);
        return readCartView(store);
      }),

    removeItem: (userId, sku) =>
      cart.withLock(userId, async (store) => {
        if (!(await store.removeLine(sku))) {
          throw cartItemNotFound();
        }
        return readCartView(store);
      }),

    clear: (userId) => cart.withLock(userId, (store) => store.clear()),

    merge: (userId, items) =>
      cart.withLock(userId, async (store) => {
        const lines = await store.listLines();
        const plan = planMerge({
          existing: new Map(lines.map((line) => [line.sku, line.quantity])),
          incoming: items,
          catalog: await store.loadCatalog(items.map((line) => line.sku)),
          maxLines: CART_LIMITS.MAX_LINES,
        });
        for (const line of plan.upserts) {
          await store.setQuantity(line.sku, line.quantity);
        }
        return {
          ...(await readCartView(store)),
          skipped: plan.skipped,
          adjusted: plan.adjusted,
        };
      }),
  };
}
