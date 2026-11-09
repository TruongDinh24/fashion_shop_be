import { and, asc, count, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import { PUBLIC_PRODUCT_STATUS, type ProductSort } from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  colors,
  productImages,
  productSports,
  productVariants,
  products,
} from '../../db/schema/index.js';
import { buildProductConditions, effectiveVariantPrice } from './products.filters.js';
import {
  categoryDefault,
  categorySelected,
  colorDefault,
  colorSelected,
  joinOn,
  localized,
  productDefault,
  productSelected,
  sportDefault,
  sportSelected,
} from './products.localization.js';
import type {
  ProductDetail,
  ProductImageView,
  ProductListItem,
  ProductsRepository,
  ProductVariantView,
} from './products.types.js';

/** Lowest/highest variant price, falling back to the base price when there are no variants. */
const priceMin =
  sql<number>`coalesce((select min(${effectiveVariantPrice}) from ${productVariants} where ${productVariants.productId} = ${products.id}), ${products.basePrice})`.as(
    'price_min',
  );
const priceMax =
  sql<number>`coalesce((select max(${effectiveVariantPrice}) from ${productVariants} where ${productVariants.productId} = ${products.id}), ${products.basePrice})`.as(
    'price_max',
  );

/** Primary image: lowest position (id breaks ties so the choice is stable). */
export const thumbnailUrl = sql<
  string | null
>`(select ${productImages.url} from ${productImages} where ${productImages.productId} = ${products.id} order by ${productImages.position} asc, ${productImages.id} asc limit 1)`.as(
  'thumbnail_url',
);

const ORDER_BY: Readonly<Record<ProductSort, readonly SQL[]>> = Object.freeze({
  newest: [desc(products.createdAt), desc(products.id)],
  price_asc: [asc(priceMin), desc(products.createdAt), desc(products.id)],
  price_desc: [desc(priceMin), desc(products.createdAt), desc(products.id)],
});

const listColumns = {
  id: products.id,
  slug: localized.productSlug,
  name: localized.productName,
  gender: products.gender,
  currency: products.currency,
  brandName: brands.name,
  brandSlug: brands.slug,
  categoryName: localized.categoryName,
  categorySlug: localized.categorySlug,
  thumbnailUrl,
  priceMin,
  priceMax,
};

export function createProductsRepository(db: Database): ProductsRepository {
  const repository: ProductsRepository = {
    async list(params) {
      const { locale } = params;
      const conditions = buildProductConditions(db, params);

      // Page rows and total run in parallel. Brand, translations, thumbnail and price range come
      // from joins/scalar subqueries, so the page costs one query regardless of its size. Only
      // products and categories that have a default-language translation are listed (the INNER
      // JOINs); the total joins them too so it always matches the rows.
      const [rows, [totals]] = await Promise.all([
        db
          .select(listColumns)
          .from(products)
          .innerJoin(brands, eq(brands.id, products.brandId))
          .innerJoin(productDefault, joinOn.productDefault())
          .leftJoin(productSelected, joinOn.productSelected(locale))
          .innerJoin(categoryDefault, joinOn.categoryDefault())
          .leftJoin(categorySelected, joinOn.categorySelected(locale))
          .where(conditions)
          .orderBy(...ORDER_BY[params.sort])
          .limit(params.limit)
          .offset(params.offset),
        db
          .select({ total: count() })
          .from(products)
          .innerJoin(productDefault, joinOn.productDefault())
          .innerJoin(categoryDefault, joinOn.categoryDefault())
          .where(conditions),
      ]);

      return {
        items: rows.map((row): ProductListItem => toListItem(row)),
        total: totals?.total ?? 0,
      };
    },

    async findBySlug(slug, locale) {
      // The slug is the one the list shows: the requested language's, or, when the product has no
      // translation in it, the default language's. Selected-language matches win a (rare) tie.
      const matchesShownSlug = or(
        eq(productSelected.slug, slug),
        and(isNull(productSelected.productId), eq(productDefault.slug, slug)),
      );
      const [row] = await db
        .select({
          ...listColumns,
          description: localized.productDescription,
          basePrice: products.basePrice,
          createdAt: products.createdAt,
        })
        .from(products)
        .innerJoin(brands, eq(brands.id, products.brandId))
        .innerJoin(productDefault, joinOn.productDefault())
        .leftJoin(productSelected, joinOn.productSelected(locale))
        .innerJoin(categoryDefault, joinOn.categoryDefault())
        .leftJoin(categorySelected, joinOn.categorySelected(locale))
        .where(and(eq(products.status, PUBLIC_PRODUCT_STATUS), matchesShownSlug))
        .orderBy(asc(sql`(${productSelected.productId} is null)`))
        .limit(1);
      if (row === undefined) {
        return undefined;
      }

      const [variantRows, imageRows, sportRows] = await Promise.all([
        db
          .select({
            id: productVariants.id,
            sku: productVariants.sku,
            size: productVariants.size,
            colorCode: productVariants.colorCode,
            colorHex: colors.hex,
            colorLabel: localized.colorLabel,
            price: productVariants.price,
            stockQuantity: productVariants.stockQuantity,
          })
          .from(productVariants)
          .innerJoin(colors, eq(colors.code, productVariants.colorCode))
          .leftJoin(colorDefault, joinOn.colorDefault())
          .leftJoin(colorSelected, joinOn.colorSelected(locale))
          .where(eq(productVariants.productId, row.id))
          .orderBy(
            asc(productVariants.colorCode),
            asc(productVariants.size),
            asc(productVariants.id),
          ),
        db
          .select()
          .from(productImages)
          .where(eq(productImages.productId, row.id))
          .orderBy(asc(productImages.position), asc(productImages.id)),
        db
          .select({ name: localized.sportName, slug: localized.sportSlug })
          .from(productSports)
          .innerJoin(sportDefault, joinOn.sportDefault())
          .leftJoin(sportSelected, joinOn.sportSelected(locale))
          .where(eq(productSports.productId, row.id))
          .orderBy(asc(localized.sportName)),
      ]);

      const variants = variantRows.map((variant): ProductVariantView =>
        Object.freeze({
          id: variant.id,
          sku: variant.sku,
          size: variant.size,
          color: variant.colorLabel,
          colorCode: variant.colorCode,
          colorHex: variant.colorHex,
          price: variant.price ?? row.basePrice,
          stockQuantity: variant.stockQuantity,
          inStock: variant.stockQuantity > 0,
        }),
      );
      const images = imageRows.map((image): ProductImageView =>
        Object.freeze({
          id: image.id,
          url: image.url,
          // No stored alt text: describe the picture with the product name in this language.
          alt: image.alt === '' ? row.name : image.alt,
          position: image.position,
          variantId: image.variantId,
        }),
      );

      const detail: ProductDetail = Object.freeze({
        ...toListItem(row),
        description: row.description,
        basePrice: row.basePrice,
        createdAt: row.createdAt,
        variants,
        images,
        sports: sportRows,
      });
      return detail;
    },
  };

  return Object.freeze(repository);
}

interface ListRow {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly gender: ProductListItem['gender'];
  readonly currency: string;
  readonly brandName: string;
  readonly brandSlug: string;
  readonly categoryName: string;
  readonly categorySlug: string;
  readonly thumbnailUrl: string | null;
  readonly priceMin: number;
  readonly priceMax: number;
}

function toListItem(row: ListRow): ProductListItem {
  return Object.freeze({
    id: row.id,
    slug: row.slug,
    name: row.name,
    gender: row.gender,
    currency: row.currency,
    brand: Object.freeze({ name: row.brandName, slug: row.brandSlug }),
    category: Object.freeze({ name: row.categoryName, slug: row.categorySlug }),
    thumbnailUrl: row.thumbnailUrl,
    priceMin: row.priceMin,
    priceMax: row.priceMax,
  });
}
