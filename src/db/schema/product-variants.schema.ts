import { sql } from 'drizzle-orm';
import { check, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { colors } from './colors.schema.js';
import { products } from './products.schema.js';

/** Purchasable size/color combinations of a product. */
export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull().unique(),
    size: text('size').notNull(),
    /** Language-neutral key into `colors`; the display label is in `color_translations`. */
    colorCode: text('color_code')
      .notNull()
      .references(() => colors.code, { onDelete: 'restrict' }),
    /** Whole VND; `null` means "use the product's basePrice". */
    price: integer('price'),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Also serves lookups by product_id (leading column).
    unique('product_variants_product_size_color_unique').on(
      table.productId,
      table.size,
      table.colorCode,
    ),
    check(
      'product_variants_price_non_negative',
      sql`${table.price} IS NULL OR ${table.price} >= 0`,
    ),
    check('product_variants_stock_non_negative', sql`${table.stockQuantity} >= 0`),
  ],
);
