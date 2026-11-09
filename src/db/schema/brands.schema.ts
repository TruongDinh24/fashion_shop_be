import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Product brands. `slug` is the public, URL-safe identifier. */
export const brands = pgTable('brands', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
