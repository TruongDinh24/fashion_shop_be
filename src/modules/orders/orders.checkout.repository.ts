import { and, eq } from 'drizzle-orm';
import {
  INITIAL_ORDER_STATUS,
  ORDER_CODE,
  ORDER_CONSTRAINTS,
  ORDER_MESSAGES,
  ORDER_SHIPPING_FEE,
} from '../../constants/orders.constants.js';
import type { Database } from '../../db/client.js';
import { orderItems, orders } from '../../db/schema/index.js';
import { getUniqueViolationConstraint } from '../../lib/errors/error-guards.js';
import { InternalError } from '../../lib/errors/http-errors.js';
import type { OrderCodeGenerator } from './orders.code.js';
import { priceOrder, type PricedOrder } from './orders.pricing.js';
import { reduceCartAfterOrder } from './orders.cart.js';
import { decrementStock, lockVariants } from './orders.stock.js';
import type {
  CheckoutInput,
  CheckoutOutcome,
  OrdersRepository,
  Queryable,
} from './orders.types.js';

export interface CheckoutDependencies {
  readonly db: Database;
  readonly generateCode: OrderCodeGenerator;
}

async function findCodeByClientRequest(
  db: Queryable,
  userId: string,
  clientRequestId: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ code: orders.code })
    .from(orders)
    .where(and(eq(orders.userId, userId), eq(orders.clientRequestId, clientRequestId)))
    .limit(1);
  return row?.code;
}

/** Skus once each, ascending: the global lock order. */
function lockOrder(input: CheckoutInput): readonly string[] {
  return [...new Set(input.items.map((item) => item.sku))].sort();
}

/**
 * Insert the order row under a fresh code. A code clash is resolved by `ON CONFLICT (code)
 * DO NOTHING` plus a retry (never by catching 23505, which would abort the transaction).
 */
async function insertOrder(
  tx: Queryable,
  generateCode: OrderCodeGenerator,
  input: CheckoutInput,
  priced: PricedOrder,
): Promise<{ readonly id: string; readonly code: string }> {
  for (let attempt = 0; attempt < ORDER_CODE.MAX_ATTEMPTS; attempt += 1) {
    const code = generateCode();
    const [row] = await tx
      .insert(orders)
      .values({
        code,
        userId: input.userId,
        status: INITIAL_ORDER_STATUS,
        currency: priced.currency,
        subtotal: priced.subtotal,
        shippingFee: priced.shippingFee,
        total: priced.total,
        ...input.shipping,
        note: input.note,
        clientRequestId: input.clientRequestId,
      })
      .onConflictDoNothing({ target: orders.code })
      .returning({ id: orders.id });
    if (row !== undefined) {
      return { id: row.id, code };
    }
  }
  throw new InternalError({ message: ORDER_MESSAGES.CODE_GENERATION_FAILED });
}

async function insertItems(tx: Queryable, orderId: string, priced: PricedOrder): Promise<void> {
  await tx.insert(orderItems).values(
    priced.lines.map(({ variant, quantity, lineTotal }) => ({
      orderId,
      variantId: variant.variantId,
      productId: variant.productId,
      sku: variant.sku,
      productName: variant.productName,
      productSlug: variant.productSlug,
      size: variant.size,
      colorCode: variant.colorCode,
      colorLabel: variant.colorLabel,
      imageUrl: variant.imageUrl,
      unitPrice: variant.unitPrice,
      quantity,
      lineTotal,
    })),
  );
}

export function createCheckout(deps: CheckoutDependencies): Pick<OrdersRepository, 'checkout'> {
  const { db, generateCode } = deps;

  async function placeInTransaction(input: CheckoutInput): Promise<string> {
    return db.transaction(async (tx) => {
      const locked = await lockVariants(tx, lockOrder(input));
      const priced = priceOrder(
        input.items,
        new Map(locked.map((variant) => [variant.sku, variant])),
        ORDER_SHIPPING_FEE,
      );
      await decrementStock(tx, priced.lines);
      await reduceCartAfterOrder(
        tx,
        input.userId,
        priced.lines.map((line) => ({ sku: line.variant.sku, quantity: line.quantity })),
      );
      const order = await insertOrder(tx, generateCode, input, priced);
      await insertItems(tx, order.id, priced);
      return order.code;
    });
  }

  async function checkout(input: CheckoutInput): Promise<CheckoutOutcome> {
    const { userId, clientRequestId } = input;
    if (clientRequestId !== null) {
      // Replay of a request that already succeeded: answer with that order, touch nothing.
      const existing = await findCodeByClientRequest(db, userId, clientRequestId);
      if (existing !== undefined) {
        return { code: existing, created: false };
      }
    }

    try {
      return { code: await placeInTransaction(input), created: true };
    } catch (error) {
      // Two concurrent requests with one key: the loser's transaction is rolled back (stock
      // included) by the unique index, and it answers with the winner's order.
      const isReplay =
        clientRequestId !== null &&
        getUniqueViolationConstraint(error) === ORDER_CONSTRAINTS.CLIENT_REQUEST_UNIQUE;
      const existing = isReplay
        ? await findCodeByClientRequest(db, userId, clientRequestId)
        : undefined;
      if (existing !== undefined) {
        return { code: existing, created: false };
      }
      throw error;
    }
  }

  return Object.freeze({ checkout });
}
