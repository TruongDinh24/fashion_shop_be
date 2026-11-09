import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Sports a product is designed for (running, football, yoga, ...).
 * Names and slugs live in `sport_translations`.
 */
export const sports = pgTable('sports', {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
