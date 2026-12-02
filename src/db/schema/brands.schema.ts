import { pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { CATALOG_UNIQUE_CONSTRAINTS } from '../../constants/admin-catalog.constants.js';
import { foldedName } from '../folded-name.js';

/**
 * Product brands. `slug` is the public, URL-safe identifier. Names are unique ignoring case and
 * accents ("Aeroflex" = "AÉROFLEX"), enforced by an index on the folded name.
 */
export const brands = pgTable(
  'brands',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex(CATALOG_UNIQUE_CONSTRAINTS.BRAND_NAME).on(foldedName(table.name))],
);
