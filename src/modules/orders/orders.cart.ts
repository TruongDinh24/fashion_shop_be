import { and, eq, gt, lte, sql } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { cartItems } from '../../db/schema/index.js';
import { lockUserCart } from '../../db/user-lock.js';
import type { Queryable } from './orders.types.js';

export interface OrderedLine {
  readonly sku: string;
  readonly quantity: number;
}

function bySku(first: OrderedLine, second: OrderedLine): number {
  if (first.sku === second.sku) {
    return 0;
  }
  return first.sku < second.sku ? -1 : 1;
}

/**
 * Take what an order bought out of the customer's cart, in the order's own transaction: a line
 * ordered in full is deleted, a line ordered in part is reduced, a sku that is not in the cart
 * is ignored. It first takes the user's cart lock (the same one every cart write takes), so a
 * cart edit cannot interleave with it: no lost update and, because checkout already holds its
 * variant locks while cart writers never lock variants, no deadlock. Lines are handled in
 * ascending sku order like the rest of checkout.
 *
 * The DELETE must run before the UPDATE for each sku: updating first would turn a line of 5
 * (order of 3) into 2 and the delete, matching `quantity <= 3`, would then remove it.
 */
export async function reduceCartAfterOrder(
  tx: Queryable & Pick<Database, 'execute'>,
  userId: string,
  lines: readonly OrderedLine[],
): Promise<void> {
  await lockUserCart(tx, userId);
  for (const { sku, quantity } of [...lines].sort(bySku)) {
    const ownLine = and(eq(cartItems.userId, userId), eq(cartItems.sku, sku));
    await tx.delete(cartItems).where(and(ownLine, lte(cartItems.quantity, quantity)));
    await tx
      .update(cartItems)
      .set({
        quantity: sql`${cartItems.quantity} - ${quantity}`,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(and(ownLine, gt(cartItems.quantity, quantity)));
  }
}
