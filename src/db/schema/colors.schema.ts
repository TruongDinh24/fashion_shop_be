import { pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { localeEnum } from './locale.schema.js';

/** Language-neutral color palette. `code` is the stable key variants point at (e.g. `black`). */
export const colors = pgTable('colors', {
  code: text('code').primaryKey(),
  hex: text('hex'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Display label of a color per language (`black` -> "Đen" / "Black"). */
export const colorTranslations = pgTable(
  'color_translations',
  {
    colorCode: text('color_code')
      .notNull()
      .references(() => colors.code, { onDelete: 'cascade' }),
    locale: localeEnum('locale').notNull(),
    label: text('label').notNull(),
  },
  (table) => [primaryKey({ columns: [table.colorCode, table.locale] })],
);
