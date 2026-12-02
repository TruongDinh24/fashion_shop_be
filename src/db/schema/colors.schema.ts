import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/** Color palette. `code` is the stable key variants point at (e.g. `black`); `label` is shown. */
export const colors = pgTable('colors', {
  code: text('code').primaryKey(),
  label: text('label').notNull(),
  hex: text('hex'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
