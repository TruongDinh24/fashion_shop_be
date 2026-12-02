import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { CURRENCY_CODE_LENGTH, DEFAULT_CURRENCY } from '../../constants/catalog.constants.js';
import {
  INITIAL_ORDER_STATUS,
  ORDER_CONSTRAINTS,
  ORDER_STATUSES,
} from '../../constants/orders.constants.js';
import { users } from './users.schema.js';

export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);

/**
 * Placed orders. Amounts are whole units of `currency` (VND), computed by the server.
 * The shipping address is free text copied at checkout. No payment data is stored.
 */
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Public reference shown to the customer, e.g. `FS251110-7KQ2XM`. */
    code: text('code').notNull().unique(ORDER_CONSTRAINTS.CODE_UNIQUE),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: orderStatusEnum('status').notNull().default(INITIAL_ORDER_STATUS),
    currency: char('currency', { length: CURRENCY_CODE_LENGTH })
      .notNull()
      .default(DEFAULT_CURRENCY),
    subtotal: bigint('subtotal', { mode: 'number' }).notNull(),
    shippingFee: bigint('shipping_fee', { mode: 'number' }).notNull(),
    total: bigint('total', { mode: 'number' }).notNull(),
    recipientName: text('recipient_name').notNull(),
    phone: text('phone').notNull(),
    addressLine: text('address_line').notNull(),
    ward: text('ward').notNull(),
    district: text('district').notNull(),
    province: text('province').notNull(),
    note: text('note'),
    /** Idempotency key chosen by the client; a retry with the same key returns the same order. */
    clientRequestId: uuid('client_request_id'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('orders_subtotal_non_negative', sql`${table.subtotal} >= 0`),
    check('orders_shipping_fee_non_negative', sql`${table.shippingFee} >= 0`),
    check('orders_total_matches', sql`${table.total} = ${table.subtotal} + ${table.shippingFee}`),
    index('orders_user_id_created_at_idx').on(table.userId, table.createdAt),
    index('orders_status_created_at_idx').on(table.status, table.createdAt),
    // NULL keys never clash, so orders placed without a key are unaffected.
    unique(ORDER_CONSTRAINTS.CLIENT_REQUEST_UNIQUE).on(table.userId, table.clientRequestId),
  ],
);
