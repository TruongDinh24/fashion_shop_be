import { and, eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createDatabase } from '../../src/db/client.js';
import {
  brands,
  categories,
  categoryTranslations,
  colors,
  colorTranslations,
  productSports,
  productTranslations,
  productVariants,
  products,
  sports,
  sportTranslations,
} from '../../src/db/schema/index.js';
import { CATEGORY_SLUGS } from './catalog-fixture-data.js';

/**
 * Catalog rows that must NOT show up in the filter options, because no ACTIVE product uses them.
 * Inserted on top of `insertCatalogFixtures`.
 */
export const UNUSED = Object.freeze({
  /** Brand without any product. */
  BRAND_NO_PRODUCTS: 'unused-brand',
  /** Brand whose only product is a draft. */
  BRAND_DRAFT_ONLY: 'draft-only-brand',
  /** Sub-category (of SHOES) whose only product is a draft. */
  CATEGORY_DRAFT_ONLY: 'giay-bong-da',
  /** Top-level category without any product. */
  CATEGORY_NO_PRODUCTS: 'phu-kien',
  /** Sport linked to the draft product only. */
  SPORT_DRAFT_ONLY: 'boi-loi',
  /** Color of the draft product's variant only. */
  COLOR_DRAFT_ONLY: 'red',
  /** Color nobody uses. */
  COLOR_NO_VARIANTS: 'green',
  /** Size of the draft product's variant only. */
  SIZE_DRAFT_ONLY: '46',
  /** The draft product is cheaper and dearer than every public product. */
  DRAFT_BASE_PRICE: 10_000,
  DRAFT_VARIANT_PRICE: 9_000_000,
} as const);

const DRAFT_PRODUCT_SLUG = 'san-pham-nhap-rieng';

async function categoryIdBySlug(pool: Pool, slug: string): Promise<string> {
  const db = createDatabase(pool);
  const [row] = await db
    .select({ id: categoryTranslations.categoryId })
    .from(categoryTranslations)
    .where(and(eq(categoryTranslations.locale, 'vi'), eq(categoryTranslations.slug, slug)));
  if (row === undefined) {
    throw new Error(`Fixture category not found: ${slug}`);
  }
  return row.id;
}

async function insertCategory(
  pool: Pool,
  parentId: string | null,
  vi: { readonly name: string; readonly slug: string },
  en: { readonly name: string; readonly slug: string },
): Promise<string> {
  const db = createDatabase(pool);
  const [category] = await db
    .insert(categories)
    .values({ parentId })
    .returning({ id: categories.id });
  if (category === undefined) {
    throw new Error(`Failed to insert category ${vi.slug}`);
  }
  await db.insert(categoryTranslations).values([
    { categoryId: category.id, locale: 'vi', ...vi },
    { categoryId: category.id, locale: 'en', ...en },
  ]);
  return category.id;
}

export async function insertUnusedCatalogRows(pool: Pool): Promise<void> {
  const db = createDatabase(pool);

  await db.insert(brands).values({ name: 'Unused', slug: UNUSED.BRAND_NO_PRODUCTS });
  const [draftBrand] = await db
    .insert(brands)
    .values({ name: 'Draft Only', slug: UNUSED.BRAND_DRAFT_ONLY })
    .returning({ id: brands.id });

  const shoesId = await categoryIdBySlug(pool, CATEGORY_SLUGS.SHOES);
  const draftCategoryId = await insertCategory(
    pool,
    shoesId,
    { name: 'Giày bóng đá', slug: UNUSED.CATEGORY_DRAFT_ONLY },
    { name: 'Football boots', slug: 'football-boots' },
  );
  await insertCategory(
    pool,
    null,
    { name: 'Phụ kiện', slug: UNUSED.CATEGORY_NO_PRODUCTS },
    { name: 'Accessories', slug: 'accessories' },
  );

  const [swimming] = await db.insert(sports).values({}).returning({ id: sports.id });
  await db.insert(colors).values([
    { code: UNUSED.COLOR_DRAFT_ONLY, hex: '#DC2626' },
    { code: UNUSED.COLOR_NO_VARIANTS, hex: '#16A34A' },
  ]);
  await db.insert(colorTranslations).values([
    { colorCode: UNUSED.COLOR_DRAFT_ONLY, locale: 'vi', label: 'Đỏ' },
    { colorCode: UNUSED.COLOR_DRAFT_ONLY, locale: 'en', label: 'Red' },
    { colorCode: UNUSED.COLOR_NO_VARIANTS, locale: 'vi', label: 'Xanh lá' },
    { colorCode: UNUSED.COLOR_NO_VARIANTS, locale: 'en', label: 'Green' },
  ]);

  if (draftBrand === undefined || swimming === undefined) {
    throw new Error('Failed to insert the draft-only brand or sport');
  }
  const [product] = await db
    .insert(products)
    .values({
      brandId: draftBrand.id,
      categoryId: draftCategoryId,
      gender: 'kids',
      status: 'draft',
      basePrice: UNUSED.DRAFT_BASE_PRICE,
    })
    .returning({ id: products.id });
  if (product === undefined) {
    throw new Error('Failed to insert the draft-only product');
  }

  await db.insert(productTranslations).values({
    productId: product.id,
    locale: 'vi',
    name: 'Sản phẩm nháp riêng',
    slug: DRAFT_PRODUCT_SLUG,
    description: '',
  });
  await db.insert(sportTranslations).values([
    { sportId: swimming.id, locale: 'vi', name: 'Bơi lội', slug: UNUSED.SPORT_DRAFT_ONLY },
    { sportId: swimming.id, locale: 'en', name: 'Swimming', slug: 'swimming' },
  ]);
  await db.insert(productSports).values({ productId: product.id, sportId: swimming.id });
  await db.insert(productVariants).values({
    productId: product.id,
    sku: 'draft-only-46-red',
    size: UNUSED.SIZE_DRAFT_ONLY,
    colorCode: UNUSED.COLOR_DRAFT_ONLY,
    price: UNUSED.DRAFT_VARIANT_PRICE,
    stockQuantity: 1,
  });
}
