import { pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { localeEnum } from './locale.schema.js';
import { sports } from './sports.schema.js';

/** Per-language name and slug of a sport (see `productTranslations` for the rules). */
export const sportTranslations = pgTable(
  'sport_translations',
  {
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sportId, table.locale] }),
    unique('sport_translations_locale_slug_unique').on(table.locale, table.slug),
  ],
);
