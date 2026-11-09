import { and, asc, count, desc, eq, exists, or, sql, type SQL } from 'drizzle-orm';
import {
  LIKE_ESCAPE,
  NO_TEXT,
  SECONDARY_LOCALE,
  type AdminProductSort,
} from '../../constants/admin-products.constants.js';
import { CATALOG_SEARCH, DEFAULT_LOCALE } from '../../constants/catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  productImages,
  productSports,
  productTranslations,
  productVariants,
  products,
  sportTranslations,
} from '../../db/schema/index.js';
import { inBrand, inCategory } from '../products/products.filters.js';
import {
  categoryDefault,
  categorySelected,
  joinOn,
  localized,
  productDefault,
  productSelected,
} from '../products/products.localization.js';
import { thumbnailUrl } from '../products/products.repository.js';
import type {
  AdminImageView,
  AdminProductDetail,
  AdminProductListItem,
  AdminProductListParams,
  AdminProductsRepository,
  AdminProductTranslation,
  AdminVariantView,
} from './admin-products.types.js';

export type AdminProductsReader = Pick<AdminProductsRepository, 'list' | 'findById'>;

const UNACCENT = sql.raw(CATALOG_SEARCH.UNACCENT_FUNCTION);

const MISSING_TRANSLATION: AdminProductTranslation = Object.freeze({
  name: NO_TEXT,
  slug: NO_TEXT,
  description: NO_TEXT,
});

const ORDER_BY: Readonly<Record<AdminProductSort, readonly SQL[]>> = Object.freeze({
  newest: [desc(products.createdAt), desc(products.id)],
  oldest: [asc(products.createdAt), asc(products.id)],
  updated: [desc(products.updatedAt), desc(products.id)],
  name: [asc(localized.productName), asc(products.id)],
});

const categoryName = sql<string>`coalesce(${categorySelected.name}, ${categoryDefault.name}, ${NO_TEXT})`;
const categorySlug = sql<string>`coalesce(${categorySelected.slug}, ${categoryDefault.slug}, ${NO_TEXT})`;

const listColumns = {
  id: products.id,
  status: products.status,
  gender: products.gender,
  name: localized.productName,
  slug: localized.productSlug,
  brandName: brands.name,
  brandSlug: brands.slug,
  categoryName,
  categorySlug,
  basePrice: products.basePrice,
  thumbnailUrl,
  createdAt: products.createdAt,
  updatedAt: products.updatedAt,
};

/**
 * Substring match on any language's name (accent- and case-insensitive: "giay" finds
 * "Giày") or on a slug. `%` and `_` in the text are matched literally.
 */
function matchesText(db: Database, search: string): SQL {
  const escaped = search.replace(LIKE_ESCAPE.SPECIAL_CHARACTERS, LIKE_ESCAPE.REPLACEMENT);
  const pattern = `${LIKE_ESCAPE.WILDCARD}${escaped}${LIKE_ESCAPE.WILDCARD}`;
  return exists(
    db
      .select({ one: sql`1` })
      .from(productTranslations)
      .where(
        and(
          eq(productTranslations.productId, products.id),
          or(
            sql`lower(${UNACCENT}(${productTranslations.name})) like lower(${UNACCENT}(${pattern}))`,
            sql`${productTranslations.slug} like lower(${pattern})`,
          ),
        ),
      ),
  );
}

function buildConditions(db: Database, params: AdminProductListParams): SQL | undefined {
  return and(
    params.status === undefined ? undefined : eq(products.status, params.status),
    params.brand === undefined ? undefined : inBrand(db, params.brand),
    params.category === undefined ? undefined : inCategory(db, params.category, params.locale),
    params.search === undefined ? undefined : matchesText(db, params.search),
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
      const { locale } = params;
      const conditions = buildConditions(db, params);

      // Page and total in parallel. Unlike the public list, a product whose category has no
      // translation still shows up (LEFT JOINs), so an admin can find and repair it.
      const [rows, [totals]] = await Promise.all([
        db
          .select(listColumns)
          .from(products)
          .innerJoin(brands, eq(brands.id, products.brandId))
          .innerJoin(productDefault, joinOn.productDefault())
          .leftJoin(productSelected, joinOn.productSelected(locale))
          .leftJoin(categoryDefault, joinOn.categoryDefault())
          .leftJoin(categorySelected, joinOn.categorySelected(locale))
          .where(conditions)
          .orderBy(...ORDER_BY[params.sort])
          .limit(params.limit)
          .offset(params.offset),
        db
          .select({ total: count() })
          .from(products)
          .innerJoin(productDefault, joinOn.productDefault())
          .where(conditions),
      ]);

      return { items: rows.map((row) => toListItem(row)), total: totals?.total ?? 0 };
    },

    async findById(id) {
      const [row] = await db
        .select({
          id: products.id,
          status: products.status,
          gender: products.gender,
          currency: products.currency,
          basePrice: products.basePrice,
          createdAt: products.createdAt,
          updatedAt: products.updatedAt,
          brandName: brands.name,
          brandSlug: brands.slug,
          categoryName: categoryDefault.name,
          categorySlug: categoryDefault.slug,
        })
        .from(products)
        .innerJoin(brands, eq(brands.id, products.brandId))
        .leftJoin(categoryDefault, joinOn.categoryDefault())
        .where(eq(products.id, id))
        .limit(1);
      if (row === undefined) {
        return undefined;
      }

      const [translationRows, variantRows, imageRows, sportRows] = await Promise.all([
        db.select().from(productTranslations).where(eq(productTranslations.productId, id)),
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
          .select({ name: sportTranslations.name, slug: sportTranslations.slug })
          .from(productSports)
          .innerJoin(
            sportTranslations,
            and(
              eq(sportTranslations.sportId, productSports.sportId),
              eq(sportTranslations.locale, DEFAULT_LOCALE),
            ),
          )
          .where(eq(productSports.productId, id))
          .orderBy(asc(sportTranslations.name)),
      ]);

      const translations = new Map(
        translationRows.map((translation): [string, AdminProductTranslation] => [
          translation.locale,
          Object.freeze({
            name: translation.name,
            slug: translation.slug,
            description: translation.description,
          }),
        ]),
      );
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
        currency: row.currency,
        basePrice: row.basePrice,
        brand: Object.freeze({ name: row.brandName, slug: row.brandSlug }),
        category: Object.freeze({
          name: row.categoryName ?? NO_TEXT,
          slug: row.categorySlug ?? NO_TEXT,
        }),
        // A product without a default-language text (broken data) is still returned, with
        // empty text, so that an admin can open it and PATCH the missing translation in.
        translations: Object.freeze({
          vi: translations.get(DEFAULT_LOCALE) ?? MISSING_TRANSLATION,
          en: translations.get(SECONDARY_LOCALE) ?? null,
        }),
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
