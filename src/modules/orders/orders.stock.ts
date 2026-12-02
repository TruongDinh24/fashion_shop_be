import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { colors, orderItems, productVariants, products } from '../../db/schema/index.js';
import { isCheckViolation } from '../../lib/errors/error-guards.js';
import { thumbnailUrl } from '../products/products.repository.js';
import { insufficientStockError, type LockedVariant, type PricedLine } from './orders.pricing.js';
import type { Queryable } from './orders.types.js';

/**
 * Read and row-lock (`FOR UPDATE OF product_variants`) the variants with these skus, in
 * ascending sku order. Every checkout locks in that one global order, so two concurrent
 * checkouts sharing skus queue up instead of deadlocking. Name, slug, color label and
 * thumbnail are read along with the rows.
 */
export async function lockVariants(
  tx: Queryable,
  skus: readonly string[],
): Promise<readonly LockedVariant[]> {
  const rows = await tx
    .select({
      variantId: productVariants.id,
      productId: products.id,
      productStatus: products.status,
      sku: productVariants.sku,
      size: productVariants.size,
      colorCode: productVariants.colorCode,
      colorLabel: colors.label,
      productName: products.name,
      productSlug: products.slug,
      imageUrl: thumbnailUrl,
      variantPrice: productVariants.price,
      basePrice: products.basePrice,
      currency: products.currency,
      stockQuantity: productVariants.stockQuantity,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(colors, eq(colors.code, productVariants.colorCode))
    .where(inArray(productVariants.sku, [...skus]))
    .orderBy(asc(productVariants.sku))
    .for('update', { of: productVariants });

  return rows.map(({ variantPrice, basePrice, ...row }): LockedVariant =>
    Object.freeze({ ...row, unitPrice: variantPrice ?? basePrice }),
  );
}

/**
 * Take the quantities out of stock. The rows are already locked and checked, but the UPDATE
 * stays conditional (and the CHECK constraint is mapped too) so stock can never go negative.
 * @throws ConflictError INSUFFICIENT_STOCK
 */
export async function decrementStock(tx: Queryable, lines: readonly PricedLine[]): Promise<void> {
  for (const line of lines) {
    try {
      const updated = await tx
        .update(productVariants)
        .set({ stockQuantity: sql`${productVariants.stockQuantity} - ${line.quantity}` })
        .where(
          and(
            eq(productVariants.id, line.variant.variantId),
            sql`${productVariants.stockQuantity} >= ${line.quantity}`,
          ),
        )
        .returning({ id: productVariants.id });
      if (updated.length === 0) {
        throw insufficientStockError();
      }
    } catch (error) {
      if (isCheckViolation(error)) {
        throw insufficientStockError();
      }
      throw error;
    }
  }
}

/**
 * Put the lines of a cancelled order back into stock, in ascending sku order (the same order
 * checkout locks in). Lines whose variant was deleted since (variant_id SET NULL) are skipped.
 */
export async function restoreStock(tx: Queryable, orderId: string): Promise<void> {
  const rows = await tx
    .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), isNotNull(orderItems.variantId)))
    .orderBy(asc(orderItems.sku), asc(orderItems.id));

  for (const { variantId, quantity } of rows) {
    if (variantId !== null) {
      await tx
        .update(productVariants)
        .set({ stockQuantity: sql`${productVariants.stockQuantity} + ${quantity}` })
        .where(eq(productVariants.id, variantId));
    }
  }
}
