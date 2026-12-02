import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { lockUserCart } from '../../db/user-lock.js';
import { cartItems, colors, productVariants, products } from '../../db/schema/index.js';
import { thumbnailUrl } from '../products/products.repository.js';
import type { CatalogLine, StoredLine } from './cart.types.js';

/** Reads and writes the rows of ONE user's cart. */
export interface CartStore {
  /** The lines in the order they were added. */
  listLines(): Promise<readonly StoredLine[]>;
  /** What the catalog says about these skus; a sku with no variant is absent from the map. */
  loadCatalog(skus: readonly string[]): Promise<ReadonlyMap<string, CatalogLine>>;
  /** Insert the line or replace its quantity. */
  setQuantity(sku: string, quantity: number): Promise<void>;
  /** `false` when the cart had no such line. */
  removeLine(sku: string): Promise<boolean>;
  clear(): Promise<void>;
}

export interface CartRepository {
  /** A store that runs each statement on its own (reads, or a single write). */
  open(userId: string): CartStore;
  /**
   * Run `work` in a transaction that first takes this user's advisory lock, so concurrent
   * writers of one cart queue up and checks like the 50-line limit hold under concurrency.
   */
  withLock<T>(userId: string, work: (store: CartStore) => Promise<T>): Promise<T>;
}

export interface CartRepositoryDependencies {
  readonly db: Database;
}

/** The query-builder surface shared by `Database` and a transaction handle. */
type Queryable = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

async function loadCatalog(
  executor: Queryable,
  skus: readonly string[],
): Promise<ReadonlyMap<string, CatalogLine>> {
  if (skus.length === 0) {
    return new Map();
  }
  const rows = await executor
    .select({
      sku: productVariants.sku,
      productSlug: products.slug,
      productName: products.name,
      size: productVariants.size,
      colorCode: productVariants.colorCode,
      colorLabel: colors.label,
      imageUrl: thumbnailUrl,
      variantPrice: productVariants.price,
      basePrice: products.basePrice,
      currency: products.currency,
      stockQuantity: productVariants.stockQuantity,
      productStatus: products.status,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(colors, eq(colors.code, productVariants.colorCode))
    .where(inArray(productVariants.sku, [...skus]));

  return new Map(
    rows.map(({ variantPrice, basePrice, ...row }): [string, CatalogLine] => [
      row.sku,
      Object.freeze({ ...row, unitPrice: variantPrice ?? basePrice }),
    ]),
  );
}

function createStore(executor: Queryable, userId: string): CartStore {
  const ownLine = (sku: string) => and(eq(cartItems.userId, userId), eq(cartItems.sku, sku));
  return {
    async listLines() {
      return executor
        .select({ sku: cartItems.sku, quantity: cartItems.quantity })
        .from(cartItems)
        .where(eq(cartItems.userId, userId))
        .orderBy(asc(cartItems.createdAt), asc(cartItems.id));
    },
    loadCatalog: (skus) => loadCatalog(executor, skus),
    async setQuantity(sku, quantity) {
      // clock_timestamp(), not now(): lines written in one transaction keep their order.
      await executor
        .insert(cartItems)
        .values({
          userId,
          sku,
          quantity,
          createdAt: sql`clock_timestamp()`,
          updatedAt: sql`clock_timestamp()`,
        })
        .onConflictDoUpdate({
          target: [cartItems.userId, cartItems.sku],
          set: { quantity, updatedAt: sql`clock_timestamp()` },
        });
    },
    async removeLine(sku) {
      const removed = await executor
        .delete(cartItems)
        .where(ownLine(sku))
        .returning({ id: cartItems.id });
      return removed.length > 0;
    },
    async clear() {
      await executor.delete(cartItems).where(eq(cartItems.userId, userId));
    },
  };
}

export function createCartRepository(deps: CartRepositoryDependencies): CartRepository {
  const { db } = deps;
  return {
    open: (userId) => createStore(db, userId),
    withLock: (userId, work) =>
      db.transaction(async (tx) => {
        await lockUserCart(tx, userId);
        return work(createStore(tx, userId));
      }),
  };
}
