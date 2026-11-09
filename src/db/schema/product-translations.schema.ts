import { pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { localeEnum } from './locale.schema.js';
import { products } from './products.schema.js';

/**
 * Per-language text of a product: one row per (product, locale). Every product must have a
 * row in the default locale; other languages are optional and fall back to it. The slug is
 * unique per language, so the same product can have a different URL in each one.
 *
 * The full-text GIN index (`product_translations_search_idx`) lives in a hand-written
 * migration because drizzle-kit cannot express the unaccent expression.
 */
export const productTranslations = pgTable(
  'product_translations',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    description: text('description').notNull().default(''),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.locale] }),
    unique('product_translations_locale_slug_unique').on(table.locale, table.slug),
  ],
);
