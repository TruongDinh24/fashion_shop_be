import { eq } from 'drizzle-orm';
import {
  SEED_IMAGE_BASE_URL,
  SEED_IMAGE_EXTENSION,
  SEED_IMAGES_PER_PRODUCT,
  SEED_PRODUCTS,
  SEED_STOCK,
  type SeedProduct,
} from '../../constants/catalog-seed.constants.js';
import {
  DEFAULT_LOCALE,
  LOCALES,
  PUBLIC_PRODUCT_STATUS,
} from '../../constants/catalog.constants.js';
import type { Database } from '../client.js';
import {
  productImages,
  productSports,
  productTranslations,
  productVariants,
  products,
} from '../schema/index.js';
import {
  requireId,
  upsertTaxonomy,
  type IdsByKey,
  type SeedExecutor,
} from './catalog-taxonomy.seeder.js';

export interface SeedSummary {
  readonly productsCreated: number;
  readonly productsSkipped: number;
}

function stockFor(productIndex: number, variantIndex: number): number {
  return (
    (productIndex * SEED_STOCK.PRODUCT_FACTOR + variantIndex * SEED_STOCK.VARIANT_FACTOR) %
    SEED_STOCK.MODULUS
  );
}

function buildVariants(product: SeedProduct, productId: string, productIndex: number) {
  const combinations = product.colors.flatMap((color) =>
    product.sizes.map((size) => ({ color, size })),
  );
  return combinations.map(({ color, size }, variantIndex) => ({
    productId,
    sku: `${product.slug[DEFAULT_LOCALE]}-${size}-${color.code}`.toLowerCase(),
    size,
    colorCode: color.code,
    price: product.premiumColor?.code === color.code ? product.premiumColor.price : null,
    stockQuantity: stockFor(productIndex, variantIndex),
  }));
}

/** No alt text is stored: the API describes images with the product name in the requested language. */
function buildImages(product: SeedProduct, productId: string) {
  return Array.from({ length: SEED_IMAGES_PER_PRODUCT }, (_, position) => ({
    productId,
    url: `${SEED_IMAGE_BASE_URL}/${product.slug[DEFAULT_LOCALE]}-${position + 1}${SEED_IMAGE_EXTENSION}`,
    position,
  }));
}

async function insertProduct(
  tx: SeedExecutor,
  product: SeedProduct,
  productIndex: number,
  ids: { readonly brandIds: IdsByKey; readonly categoryIds: IdsByKey; readonly sportIds: IdsByKey },
): Promise<void> {
  const [inserted] = await tx
    .insert(products)
    .values({
      gender: product.gender,
      status: PUBLIC_PRODUCT_STATUS,
      basePrice: product.basePrice,
      brandId: requireId(ids.brandIds, product.brand),
      categoryId: requireId(ids.categoryIds, product.category),
    })
    .returning({ id: products.id });
  if (inserted === undefined) {
    throw new Error(`Failed to insert product ${product.slug[DEFAULT_LOCALE]}`);
  }

  await tx.insert(productTranslations).values(
    LOCALES.map((locale) => ({
      productId: inserted.id,
      locale,
      name: product.name[locale],
      slug: product.slug[locale],
      description: product.description[locale],
    })),
  );
  await tx.insert(productVariants).values(buildVariants(product, inserted.id, productIndex));
  await tx.insert(productImages).values(buildImages(product, inserted.id));
  await tx.insert(productSports).values(
    product.sports.map((key) => ({
      productId: inserted.id,
      sportId: requireId(ids.sportIds, key),
    })),
  );
}

/**
 * Idempotent: taxonomy rows are matched by slug/code and products by their default-language
 * slug. A product that already exists is left untouched (its translations, variants and images
 * are not re-created).
 */
export async function seedCatalog(db: Database): Promise<SeedSummary> {
  return db.transaction(async (tx) => {
    const taxonomy = await upsertTaxonomy(tx);
    const existingRows = await tx
      .select({ slug: productTranslations.slug })
      .from(productTranslations)
      .where(eq(productTranslations.locale, DEFAULT_LOCALE));
    const existingSlugs = new Set(existingRows.map((row) => row.slug));
    let productsCreated = 0;

    for (const [productIndex, product] of SEED_PRODUCTS.entries()) {
      if (existingSlugs.has(product.slug[DEFAULT_LOCALE])) {
        continue;
      }
      await insertProduct(tx, product, productIndex, taxonomy);
      productsCreated += 1;
    }

    return Object.freeze({
      productsCreated,
      productsSkipped: SEED_PRODUCTS.length - productsCreated,
    });
  });
}
