import { asc, eq, inArray, or, sql } from 'drizzle-orm';
import { PUBLIC_PRODUCT_STATUS } from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  categories,
  colors,
  productSports,
  productVariants,
  products,
  sports,
} from '../../db/schema/index.js';
import { effectiveVariantPrice } from '../products/products.filters.js';
import type { CatalogFiltersRepository, PriceRange } from './catalog.types.js';

/** Lowest/highest variant price of a product, its base price when it has no variants. */
const lowestPrice = sql<number>`coalesce((select min(${effectiveVariantPrice}) from ${productVariants} where ${productVariants.productId} = ${products.id}), ${products.basePrice})`;
const highestPrice = sql<number>`coalesce((select max(${effectiveVariantPrice}) from ${productVariants} where ${productVariants.productId} = ${products.id}), ${products.basePrice})`;

export function createCatalogFiltersRepository(db: Database): CatalogFiltersRepository {
  /**
   * What the public product list shows: active products. An option is only offered when it is
   * used by such a product, so selecting it never gives an empty list.
   */
  const isPublicProduct = eq(products.status, PUBLIC_PRODUCT_STATUS);

  const publicProductIds = db.select({ id: products.id }).from(products).where(isPublicProduct);

  const repository: CatalogFiltersRepository = {
    async listCategories() {
      const usedIds = db.select({ id: products.categoryId }).from(products).where(isPublicProduct);
      const parentsOfUsed = db
        .select({ id: categories.parentId })
        .from(categories)
        .where(inArray(categories.id, usedIds));

      const rows = await db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          name: categories.name,
          slug: categories.slug,
        })
        .from(categories)
        .where(or(inArray(categories.id, usedIds), inArray(categories.id, parentsOfUsed)))
        .orderBy(asc(categories.sortOrder), asc(categories.name), asc(categories.id));
      return rows.map((row) => Object.freeze(row));
    },

    async listBrands() {
      const rows = await db
        .select({ name: brands.name, slug: brands.slug })
        .from(brands)
        .where(
          inArray(
            brands.id,
            db.select({ id: products.brandId }).from(products).where(isPublicProduct),
          ),
        )
        .orderBy(asc(brands.name), asc(brands.id));
      return rows.map((row) => Object.freeze(row));
    },

    async listSports() {
      const usedIds = db
        .select({ id: productSports.sportId })
        .from(productSports)
        .where(inArray(productSports.productId, publicProductIds));

      const rows = await db
        .select({ name: sports.name, slug: sports.slug })
        .from(sports)
        .where(inArray(sports.id, usedIds))
        .orderBy(asc(sports.name), asc(sports.id));
      return rows.map((row) => Object.freeze(row));
    },

    async listColors() {
      const usedCodes = db
        .select({ code: productVariants.colorCode })
        .from(productVariants)
        .where(inArray(productVariants.productId, publicProductIds));

      const rows = await db
        .select({ code: colors.code, label: colors.label, hex: colors.hex })
        .from(colors)
        .where(inArray(colors.code, usedCodes))
        .orderBy(asc(colors.label), asc(colors.code));
      return rows.map((row) => Object.freeze(row));
    },

    async listSizes() {
      const rows = await db
        .selectDistinct({ size: productVariants.size })
        .from(productVariants)
        .where(inArray(productVariants.productId, publicProductIds));
      return rows.map((row) => row.size);
    },

    async getPriceRange() {
      const [row] = await db
        .select({
          min: sql<number | null>`min(${lowestPrice})`,
          max: sql<number | null>`max(${highestPrice})`,
        })
        .from(products)
        .where(isPublicProduct);
      const range: PriceRange = Object.freeze({ min: row?.min ?? null, max: row?.max ?? null });
      return range;
    },
  };

  return Object.freeze(repository);
}
