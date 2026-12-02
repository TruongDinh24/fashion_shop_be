import { and, asc, count, desc, eq, or, sql, type SQL } from 'drizzle-orm';
import { LIKE_ESCAPE, type AdminProductSort } from '../../constants/admin-products.constants.js';
import { CATALOG_SEARCH } from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  categories,
  productImages,
  productSports,
  productVariants,
  products,
  sports,
} from '../../db/schema/index.js';
import { inBrand, inCategory } from '../products/products.filters.js';
import { thumbnailUrl } from '../products/products.repository.js';
import type {
  AdminImageView,
  AdminProductDetail,
  AdminProductListItem,
  AdminProductListParams,
  AdminProductsRepository,
  AdminVariantView,
} from './admin-products.types.js';

export type AdminProductsReader = Pick<AdminProductsRepository, 'list' | 'findById'>;

const UNACCENT = sql.raw(CATALOG_SEARCH.UNACCENT_FUNCTION);

const ORDER_BY: Readonly<Record<AdminProductSort, readonly SQL[]>> = Object.freeze({
  newest: [desc(products.createdAt), desc(products.id)],
  oldest: [asc(products.createdAt), asc(products.id)],
  updated: [desc(products.updatedAt), desc(products.id)],
  name: [asc(products.name), asc(products.id)],
});

const listColumns = {
  id: products.id,
  status: products.status,
  gender: products.gender,
  name: products.name,
  slug: products.slug,
  brandName: brands.name,
  brandSlug: brands.slug,
  categoryName: categories.name,
  categorySlug: categories.slug,
  basePrice: products.basePrice,
  thumbnailUrl,
  createdAt: products.createdAt,
  updatedAt: products.updatedAt,
};

/**
 * Substring match on the name (accent- and case-insensitive: "giay" finds "Giày") or on the
 * slug. `%` and `_` in the text are matched literally.
 */
function matchesText(search: string): SQL | undefined {
  const escaped = search.replace(LIKE_ESCAPE.SPECIAL_CHARACTERS, LIKE_ESCAPE.REPLACEMENT);
  const pattern = `${LIKE_ESCAPE.WILDCARD}${escaped}${LIKE_ESCAPE.WILDCARD}`;
  return or(
    sql`lower(${UNACCENT}(${products.name})) like lower(${UNACCENT}(${pattern}))`,
    sql`${products.slug} like lower(${pattern})`,
  );
}

function buildConditions(db: Database, params: AdminProductListParams): SQL | undefined {
  return and(
    params.status === undefined ? undefined : eq(products.status, params.status),
    params.brand === undefined ? undefined : inBrand(db, params.brand),
    params.category === undefined ? undefined : inCategory(db, params.category),
    params.search === undefined ? undefined : matchesText(params.search),
  );
}

interface ListRow {
  readonly id: string;
  readonly status: AdminProductListItem['status'];
  readonly gender: AdminProductListItem['gender'];
  readonly name: string;
  readonly slug: string;
  readonly brandName: string;
  readonly brandSlug: string;
  readonly categoryName: string;
  readonly categorySlug: string;
  readonly basePrice: number;
  readonly thumbnailUrl: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

function toListItem(row: ListRow): AdminProductListItem {
  return Object.freeze({
    id: row.id,
    status: row.status,
    gender: row.gender,
    name: row.name,
    slug: row.slug,
    brand: Object.freeze({ name: row.brandName, slug: row.brandSlug }),
    category: Object.freeze({ name: row.categoryName, slug: row.categorySlug }),
    basePrice: row.basePrice,
    thumbnailUrl: row.thumbnailUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export function createAdminProductsReader(db: Database): AdminProductsReader {
  const reader: AdminProductsReader = {
    async list(params) {
      const conditions = buildConditions(db, params);

      // Page and total in parallel.
      const [rows, [totals]] = await Promise.all([
        db
          .select(listColumns)
          .from(products)
          .innerJoin(brands, eq(brands.id, products.brandId))
          .innerJoin(categories, eq(categories.id, products.categoryId))
          .where(conditions)
          .orderBy(...ORDER_BY[params.sort])
          .limit(params.limit)
          .offset(params.offset),
        db.select({ total: count() }).from(products).where(conditions),
      ]);

      return { items: rows.map((row) => toListItem(row)), total: totals?.total ?? 0 };
    },

    async findById(id) {
      const [row] = await db
        .select({
          id: products.id,
          status: products.status,
          gender: products.gender,
          name: products.name,
          slug: products.slug,
          description: products.description,
          currency: products.currency,
          basePrice: products.basePrice,
          createdAt: products.createdAt,
          updatedAt: products.updatedAt,
          brandName: brands.name,
          brandSlug: brands.slug,
          categoryName: categories.name,
          categorySlug: categories.slug,
        })
        .from(products)
        .innerJoin(brands, eq(brands.id, products.brandId))
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(eq(products.id, id))
        .limit(1);
      if (row === undefined) {
        return undefined;
      }

      const [variantRows, imageRows, sportRows] = await Promise.all([
        db
          .select()
          .from(productVariants)
          .where(eq(productVariants.productId, id))
          .orderBy(
            asc(productVariants.colorCode),
            asc(productVariants.size),
            asc(productVariants.id),
          ),
        db
          .select({
            id: productImages.id,
            url: productImages.url,
            alt: productImages.alt,
            position: productImages.position,
            variantId: productImages.variantId,
            variantSku: productVariants.sku,
          })
          .from(productImages)
          .leftJoin(productVariants, eq(productVariants.id, productImages.variantId))
          .where(eq(productImages.productId, id))
          .orderBy(asc(productImages.position), asc(productImages.id)),
        db
          .select({ name: sports.name, slug: sports.slug })
          .from(productSports)
          .innerJoin(sports, eq(sports.id, productSports.sportId))
          .where(eq(productSports.productId, id))
          .orderBy(asc(sports.name)),
      ]);

      const variants = variantRows.map((variant): AdminVariantView =>
        Object.freeze({
          id: variant.id,
          sku: variant.sku,
          size: variant.size,
          colorCode: variant.colorCode,
          price: variant.price,
          effectivePrice: variant.price ?? row.basePrice,
          stockQuantity: variant.stockQuantity,
        }),
      );
      const images = imageRows.map((image): AdminImageView => Object.freeze({ ...image }));

      const detail: AdminProductDetail = Object.freeze({
        id: row.id,
        status: row.status,
        gender: row.gender,
        name: row.name,
        slug: row.slug,
        description: row.description,
        currency: row.currency,
        basePrice: row.basePrice,
        brand: Object.freeze({ name: row.brandName, slug: row.brandSlug }),
        category: Object.freeze({ name: row.categoryName, slug: row.categorySlug }),
        sports: sportRows,
        variants,
        images,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
      return detail;
    },
  };

  return Object.freeze(reader);
}
