import { sql } from 'drizzle-orm';
import { check, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { CART_CONSTRAINTS, CART_LIMITS } from '../../constants/cart.constants.js';
import { users } from './users.schema.js';

/**
 * One line of a customer's cart: a variant sku and how many. Prices, names and stock are read
 * live from the catalog, never stored. `sku` is deliberately NOT a foreign key to
 * `product_variants`: an admin PATCH of a product hard-deletes replaced variants, and a line
 * must survive that and read as unavailable instead of vanishing (or blocking the PATCH).
 */
export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Also serves every lookup by user_id (leading column).
    unique(CART_CONSTRAINTS.USER_SKU_UNIQUE).on(table.userId, table.sku),
    check(
      CART_CONSTRAINTS.QUANTITY_RANGE,
      sql`${table.quantity} between ${sql.raw(String(CART_LIMITS.MIN_QUANTITY))} and ${sql.raw(String(CART_LIMITS.MAX_QUANTITY))}`,
    ),
  ],
);
