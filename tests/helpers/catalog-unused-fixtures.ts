import { eq } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createDatabase } from '../../src/db/client.js';
import {
  brands,
  categories,
  colors,
  productSports,
  productVariants,
  products,
  sports,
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
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.slug, slug));
  if (row === undefined) {
    throw new Error(`Fixture category not found: ${slug}`);
  }
  return row.id;
}

async function insertCategory(
  pool: Pool,
  parentId: string | null,
  text: { readonly name: string; readonly slug: string },
): Promise<string> {
  const db = createDatabase(pool);
  const [category] = await db
    .insert(categories)
    .values({ parentId, ...text })
    .returning({ id: categories.id });
  if (category === undefined) {
    throw new Error(`Failed to insert category ${text.slug}`);
  }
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
  const draftCategoryId = await insertCategory(pool, shoesId, {
    name: 'Giày bóng đá',
    slug: UNUSED.CATEGORY_DRAFT_ONLY,
  });
  await insertCategory(pool, null, { name: 'Phụ kiện', slug: UNUSED.CATEGORY_NO_PRODUCTS });

  const [swimming] = await db
    .insert(sports)
    .values({ name: 'Bơi lội', slug: UNUSED.SPORT_DRAFT_ONLY })
    .returning({ id: sports.id });
  await db.insert(colors).values([
    { code: UNUSED.COLOR_DRAFT_ONLY, hex: '#DC2626', label: 'Đỏ' },
    { code: UNUSED.COLOR_NO_VARIANTS, hex: '#16A34A', label: 'Xanh lá' },
  ]);

  if (draftBrand === undefined || swimming === undefined) {
    throw new Error('Failed to insert the draft-only brand or sport');
  }
  const [product] = await db
    .insert(products)
    .values({
      name: 'Sản phẩm nháp riêng',
      slug: DRAFT_PRODUCT_SLUG,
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
