import { index, integer, pgTable, timestamp, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';

/**
 * Category tree (parent -> children). Top-level categories have no parent.
 * Names and slugs live in `category_translations`.
 */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'set null',
    }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('categories_parent_id_idx').on(table.parentId)],
);
