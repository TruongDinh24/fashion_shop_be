import { pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { CATALOG_UNIQUE_CONSTRAINTS } from '../../constants/admin-catalog.constants.js';
import { foldedName } from '../folded-name.js';

/**
 * Sports a product is designed for (running, football, yoga, ...). Names are unique ignoring
 * case and accents.
 */
export const sports = pgTable(
  'sports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique(CATALOG_UNIQUE_CONSTRAINTS.SPORT_SLUG).on(table.slug),
    uniqueIndex(CATALOG_UNIQUE_CONSTRAINTS.SPORT_NAME).on(foldedName(table.name)),
  ],
);
