import { index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { productVariants } from './product-variants.schema.js';
import { products } from './products.schema.js';

/** Product gallery. `variantId` is set when an image shows one specific variant. */
export const productImages = pgTable(
  'product_images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id').references(() => productVariants.id, { onDelete: 'set null' }),
    url: text('url').notNull(),
    alt: text('alt').notNull().default(''),
    /** Lowest position is the primary image. */
    position: integer('position').notNull().default(0),
  },
  (table) => [index('product_images_product_id_position_idx').on(table.productId, table.position)],
);
