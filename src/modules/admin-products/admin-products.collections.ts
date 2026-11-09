import { eq, inArray } from 'drizzle-orm';
import { productImages, productSports, productVariants } from '../../db/schema/index.js';
import type { ImageInput, VariantInput } from './admin-products.schemas.js';
import type { Queryable } from './admin-products.types.js';

/** Variant id by sku, for one product. */
export type VariantIdsBySku = ReadonlyMap<string, string>;

/** Replace the product's sports with exactly `sportIds`. */
export async function replaceSports(
  db: Queryable,
  productId: string,
  sportIds: readonly string[],
): Promise<void> {
  await db.delete(productSports).where(eq(productSports.productId, productId));
  if (sportIds.length > 0) {
    await db.insert(productSports).values(sportIds.map((sportId) => ({ productId, sportId })));
  }
}

export async function loadVariantIdsBySku(
  db: Queryable,
  productId: string,
): Promise<VariantIdsBySku> {
  const rows = await db
    .select({ id: productVariants.id, sku: productVariants.sku })
    .from(productVariants)
    .where(eq(productVariants.productId, productId));
  return new Map(rows.map((row) => [row.sku, row.id]));
}

/**
 * Make the product's variants exactly `variants`, matched by sku: a known sku is updated in
 * place (its id, and so anything pointing at it, survives), a new sku is inserted and a sku
 * that is not listed is deleted (images that showed it keep existing, unlinked).
 *
 * A sku that belongs to ANOTHER product is not matched, so inserting it violates the unique
 * constraint and the caller answers 409.
 * @returns the id of every variant of the product after the sync, by sku
 */
export async function syncVariants(
  db: Queryable,
  productId: string,
  variants: readonly VariantInput[],
): Promise<VariantIdsBySku> {
  const existing = await loadVariantIdsBySku(db, productId);
  const requestedSkus = new Set(variants.map((variant) => variant.sku));

  const removedIds = [...existing].filter(([sku]) => !requestedSkus.has(sku)).map(([, id]) => id);
  if (removedIds.length > 0) {
    await db.delete(productVariants).where(inArray(productVariants.id, removedIds));
  }

  const idsBySku = new Map([...existing].filter(([sku]) => requestedSkus.has(sku)));
  const inserts: (typeof productVariants.$inferInsert)[] = [];
  for (const variant of variants) {
    const values = {
      size: variant.size,
      colorCode: variant.color,
      price: variant.price ?? null,
      stockQuantity: variant.stockQuantity,
    };
    const id = existing.get(variant.sku);
    if (id === undefined) {
      inserts.push({ productId, sku: variant.sku, ...values });
    } else {
      await db.update(productVariants).set(values).where(eq(productVariants.id, id));
    }
  }

  if (inserts.length > 0) {
    const created = await db
      .insert(productVariants)
      .values(inserts)
      .returning({ id: productVariants.id, sku: productVariants.sku });
    created.forEach((row) => idsBySku.set(row.sku, row.id));
  }
  return idsBySku;
}

/**
 * Replace the product's gallery with exactly `images`. Image ids are NOT stable across
 * replacements. A missing position defaults to the index in the array.
 */
export async function replaceImages(
  db: Queryable,
  productId: string,
  images: readonly ImageInput[],
  variantIdBySku: VariantIdsBySku,
): Promise<void> {
  await db.delete(productImages).where(eq(productImages.productId, productId));
  if (images.length > 0) {
    await db.insert(productImages).values(
      images.map((image, index) => ({
        productId,
        url: image.url,
        alt: image.alt,
        position: image.position ?? index,
        variantId:
          image.variantSku === undefined ? null : (variantIdBySku.get(image.variantSku) ?? null),
      })),
    );
  }
}
