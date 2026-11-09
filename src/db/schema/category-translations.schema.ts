import { pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { categories } from './categories.schema.js';
import { localeEnum } from './locale.schema.js';

/** Per-language name and slug of a category (see `productTranslations` for the rules). */
export const categoryTranslations = pgTable(
  'category_translations',
  {
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.categoryId, table.locale] }),
    unique('category_translations_locale_slug_unique').on(table.locale, table.slug),
  ],
);
