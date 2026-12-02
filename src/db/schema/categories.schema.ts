import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { CATALOG_UNIQUE_CONSTRAINTS } from '../../constants/admin-catalog.constants.js';
import { foldedName } from '../folded-name.js';

/**
 * Category tree (parent -> children). Top-level categories have no parent. Names are unique
 * ignoring case and accents across the whole tree (not per parent).
 */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('categories_parent_id_idx').on(table.parentId),
    unique(CATALOG_UNIQUE_CONSTRAINTS.CATEGORY_SLUG).on(table.slug),
    uniqueIndex(CATALOG_UNIQUE_CONSTRAINTS.CATEGORY_NAME).on(foldedName(table.name)),
  ],
);
