import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { ORDER_CONSTRAINTS } from '../../constants/orders.constants.js';
import { orders } from './orders.schema.js';
import { productVariants } from './product-variants.schema.js';
import { products } from './products.schema.js';

/**
 * Lines of an order. Everything shown to the customer is a snapshot taken at checkout, so the
 * line survives later catalog edits. The variant/product links are `SET NULL` on delete because
 * an admin PATCH of a product replaces (hard-deletes) its variants; a line without a variant is
 * simply not restocked when its order is cancelled.
 */
export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    sku: text('sku').notNull(),
    productName: text('product_name').notNull(),
    productSlug: text('product_slug').notNull(),
    size: text('size').notNull(),
    colorCode: text('color_code').notNull(),
    colorLabel: text('color_label').notNull(),
    imageUrl: text('image_url'),
    /** Effective price (variant override, else base price) at checkout, whole VND. */
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotal: bigint('line_total', { mode: 'number' }).notNull(),
  },
  (table) => [
    check('order_items_quantity_positive', sql`${table.quantity} > 0`),
    check('order_items_unit_price_non_negative', sql`${table.unitPrice} >= 0`),
    check(
      'order_items_line_total_matches',
      sql`${table.lineTotal} = ${table.unitPrice}::bigint * ${table.quantity}`,
    ),
    // Also serves lookups by order_id (leading column).
    unique(ORDER_CONSTRAINTS.ITEM_SKU_UNIQUE).on(table.orderId, table.sku),
    // FK columns with ON DELETE SET NULL: deleting a variant/product must not scan the table.
    index('order_items_variant_id_idx').on(table.variantId),
    index('order_items_product_id_idx').on(table.productId),
  ],
);
