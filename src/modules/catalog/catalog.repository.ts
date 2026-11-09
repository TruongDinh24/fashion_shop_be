import { and, asc, eq, exists, inArray, or, sql, type SQL } from 'drizzle-orm';
import {
  DEFAULT_LOCALE,
  PUBLIC_PRODUCT_STATUS,
  type Locale,
} from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  categories,
  categoryTranslations,
  colors,
  productSports,
  productTranslations,
  productVariants,
  products,
  sports,
} from '../../db/schema/index.js';
import { effectiveVariantPrice } from '../products/products.filters.js';
import {
  categoryDefault,
  categorySelected,
  colorDefault,
  colorSelected,
  localized,
  sportDefault,
  sportSelected,
} from '../products/products.localization.js';
import type { CatalogFiltersRepository, PriceRange } from './catalog.types.js';

/** Lowest/highest variant price of a product, its base price when it has no variants. */
const lowestPrice = sql<number>`coalesce((select min(${effectiveVariantPrice}) from ${productVariants} where ${productVariants.productId} = ${products.id}), ${products.basePrice})`;
const highestPrice = sql<number>`coalesce((select max(${effectiveVariantPrice}) from ${productVariants} where ${productVariants.productId} = ${products.id}), ${products.basePrice})`;

const colorLabel = sql<string>`coalesce(${colorSelected.label}, ${colorDefault.label}, ${colors.code})`;

export function createCatalogFiltersRepository(db: Database): CatalogFiltersRepository {
  /**
   * What the public product list shows: active products that have default-language text for
   * the product and its category (the list INNER JOINs both). An option is only offered when it
   * is used by such a product, so selecting it never gives an empty list.
   */
  const isPublicProduct: SQL | undefined = and(
    eq(products.status, PUBLIC_PRODUCT_STATUS),
    exists(
      db
        .select({ one: sql`1` })
        .from(productTranslations)
        .where(
          and(
            eq(productTranslations.productId, products.id),
            eq(productTranslations.locale, DEFAULT_LOCALE),
          ),
        ),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(categoryTranslations)
        .where(
          and(
            eq(categoryTranslations.categoryId, products.categoryId),
            eq(categoryTranslations.locale, DEFAULT_LOCALE),
          ),
        ),
    ),
  );

  const publicProductIds = db.select({ id: products.id }).from(products).where(isPublicProduct);

  const repository: CatalogFiltersRepository = {
    async listCategories(locale: Locale) {
      const usedIds = db.select({ id: products.categoryId }).from(products).where(isPublicProduct);
      const parentsOfUsed = db
        .select({ id: categories.parentId })
        .from(categories)
        .where(inArray(categories.id, usedIds));

      const rows = await db
        .select({
          id: categories.id,
          parentId: categories.parentId,
          name: localized.categoryName,
          slug: localized.categorySlug,
        })
        .from(categories)
        .innerJoin(
          categoryDefault,
          and(
            eq(categoryDefault.categoryId, categories.id),
            eq(categoryDefault.locale, DEFAULT_LOCALE),
          ),
        )
        .leftJoin(
          categorySelected,
          and(eq(categorySelected.categoryId, categories.id), eq(categorySelected.locale, locale)),
        )
        .where(or(inArray(categories.id, usedIds), inArray(categories.id, parentsOfUsed)))
        .orderBy(asc(categories.sortOrder), asc(localized.categoryName), asc(categories.id));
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

    async listSports(locale: Locale) {
      const usedIds = db
        .select({ id: productSports.sportId })
        .from(productSports)
        .where(inArray(productSports.productId, publicProductIds));

      const rows = await db
        .select({ name: localized.sportName, slug: localized.sportSlug })
        .from(sports)
        .innerJoin(
          sportDefault,
          and(eq(sportDefault.sportId, sports.id), eq(sportDefault.locale, DEFAULT_LOCALE)),
        )
        .leftJoin(
          sportSelected,
          and(eq(sportSelected.sportId, sports.id), eq(sportSelected.locale, locale)),
        )
        .where(inArray(sports.id, usedIds))
        .orderBy(asc(localized.sportName), asc(sports.id));
      return rows.map((row) => Object.freeze(row));
    },

    async listColors(locale: Locale) {
      const usedCodes = db
        .select({ code: productVariants.colorCode })
        .from(productVariants)
        .where(inArray(productVariants.productId, publicProductIds));

      const rows = await db
        .select({ code: colors.code, label: colorLabel, hex: colors.hex })
        .from(colors)
        .leftJoin(
          colorDefault,
          and(eq(colorDefault.colorCode, colors.code), eq(colorDefault.locale, DEFAULT_LOCALE)),
        )
        .leftJoin(
          colorSelected,
          and(eq(colorSelected.colorCode, colors.code), eq(colorSelected.locale, locale)),
        )
        .where(inArray(colors.code, usedCodes))
        .orderBy(asc(colorLabel), asc(colors.code));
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
