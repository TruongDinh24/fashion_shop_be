import { index, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';
import { products } from './products.schema.js';
import { sports } from './sports.schema.js';

/** Many-to-many link between products and sports. */
export const productSports = pgTable(
  'product_sports',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.productId, table.sportId] }),
    index('product_sports_sport_id_idx').on(table.sportId),
  ],
);
