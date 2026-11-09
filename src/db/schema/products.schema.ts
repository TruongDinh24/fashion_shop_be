import { sql } from 'drizzle-orm';
import { char, check, index, integer, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import {
  CURRENCY_CODE_LENGTH,
  DEFAULT_CURRENCY,
  DEFAULT_PRODUCT_STATUS,
  PRODUCT_GENDERS,
  PRODUCT_STATUSES,
} from '../../constants/catalog.constants.js';
import { brands } from './brands.schema.js';
import { categories } from './categories.schema.js';

export const productGenderEnum = pgEnum('product_gender', PRODUCT_GENDERS);
export const productStatusEnum = pgEnum('product_status', PRODUCT_STATUSES);

/**
 * Sellable products. `basePrice` is whole VND; a variant may override it.
 * Language-dependent text (name, slug, description) lives in `product_translations`.
 */
export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'restrict' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    gender: productGenderEnum('gender').notNull(),
    status: productStatusEnum('status').notNull().default(DEFAULT_PRODUCT_STATUS),
    basePrice: integer('base_price').notNull(),
    currency: char('currency', { length: CURRENCY_CODE_LENGTH })
      .notNull()
      .default(DEFAULT_CURRENCY),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check('products_base_price_non_negative', sql`${table.basePrice} >= 0`),
    index('products_status_created_at_idx').on(table.status, table.createdAt),
    index('products_category_id_status_idx').on(table.categoryId, table.status),
    index('products_brand_id_idx').on(table.brandId),
    index('products_gender_idx').on(table.gender),
  ],
);
