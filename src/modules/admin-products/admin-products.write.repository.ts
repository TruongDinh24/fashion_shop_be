import { eq } from 'drizzle-orm';
import {
  ADMIN_PRODUCT_MESSAGES,
  ARCHIVED_PRODUCT_STATUS,
  UNIQUE_CONSTRAINTS,
} from '../../constants/admin-products.constants.js';
import { ERROR_CODES, type ErrorCode } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import { products } from '../../db/schema/index.js';
import { getUniqueViolationConstraint } from '../../lib/errors/error-guards.js';
import { ConflictError, InternalError } from '../../lib/errors/http-errors.js';
import {
  loadVariantIdsBySku,
  replaceImages,
  replaceSports,
  syncVariants,
} from './admin-products.collections.js';
import {
  assertNoUnknownReferences,
  findUnknownImageVariants,
  resolveReferences,
  type ResolvedReferences,
} from './admin-products.references.js';
import type { CreateProductInput, UpdateProductInput } from './admin-products.schemas.js';
import { availableSlug } from './admin-products.slugs.js';
import type { AdminProductsRepository, Queryable } from './admin-products.types.js';

export type AdminProductsWriter = Pick<AdminProductsRepository, 'create' | 'update' | 'archive'>;

interface ConflictInfo {
  readonly code: ErrorCode;
  readonly message: string;
}

/** Unique constraints that get a specific 409 instead of the generic one. */
const CONFLICTS: ReadonlyMap<string, ConflictInfo> = new Map([
  [
    UNIQUE_CONSTRAINTS.PRODUCT_SLUG,
    { code: ERROR_CODES.PRODUCT_SLUG_TAKEN, message: ADMIN_PRODUCT_MESSAGES.PRODUCT_SLUG_TAKEN },
  ],
  [
    UNIQUE_CONSTRAINTS.VARIANT_SKU,
    { code: ERROR_CODES.SKU_ALREADY_EXISTS, message: ADMIN_PRODUCT_MESSAGES.SKU_ALREADY_EXISTS },
  ],
  [
    UNIQUE_CONSTRAINTS.VARIANT_COMBINATION,
    {
      code: ERROR_CODES.VARIANT_COMBINATION_TAKEN,
      message: ADMIN_PRODUCT_MESSAGES.VARIANT_COMBINATION_TAKEN,
    },
  ],
]);

/**
 * Run `work` in one transaction: any error rolls everything back. A unique violation is
 * translated into a 409 that names what clashed; other errors pass through untouched.
 */
async function runWrite<T>(db: Database, work: (tx: Queryable) => Promise<T>): Promise<T> {
  try {
    return await db.transaction((tx) => work(tx));
  } catch (error) {
    const constraint = getUniqueViolationConstraint(error);
    const conflict = constraint === undefined ? undefined : CONFLICTS.get(constraint);
    if (conflict !== undefined) {
      throw new ConflictError({
        code: conflict.code,
        message: conflict.message,
        ...(error instanceof Error ? { cause: error } : {}),
      });
    }
    throw error;
  }
}

/** Resolved ids are present once `assertNoUnknownReferences` passed; anything else is a bug. */
function required(id: string | undefined): string {
  if (id === undefined) {
    throw new InternalError();
  }
  return id;
}

/** The skus the product will have once the patch is applied (images may point at any of them). */
async function skusAfterUpdate(
  db: Queryable,
  productId: string,
  patch: UpdateProductInput,
): Promise<ReadonlySet<string>> {
  return patch.variants === undefined
    ? new Set((await loadVariantIdsBySku(db, productId)).keys())
    : new Set(patch.variants.map((variant) => variant.sku));
}

function scalarChanges(patch: UpdateProductInput, references: ResolvedReferences) {
  return {
    ...(patch.name === undefined ? {} : { name: patch.name }),
    ...(patch.slug === undefined ? {} : { slug: patch.slug }),
    ...(patch.description === undefined ? {} : { description: patch.description }),
    ...(patch.gender === undefined ? {} : { gender: patch.gender }),
    ...(patch.status === undefined ? {} : { status: patch.status }),
    ...(patch.basePrice === undefined ? {} : { basePrice: patch.basePrice }),
    ...(references.brandId === undefined ? {} : { brandId: references.brandId }),
    ...(references.categoryId === undefined ? {} : { categoryId: references.categoryId }),
  };
}

export interface InsertedProduct {
  readonly id: string;
  readonly slug: string;
}

/**
 * Insert one product with its sports, variants and images inside the caller's transaction.
 * `references` must already be resolved and checked (brand and category ids present); without
 * an explicit slug a free one is derived from the name (`-2`, `-3`... in the same transaction).
 */
export async function insertProduct(
  tx: Queryable,
  input: CreateProductInput,
  references: ResolvedReferences,
): Promise<InsertedProduct> {
  const [created] = await tx
    .insert(products)
    .values({
      name: input.name,
      slug: input.slug ?? (await availableSlug(tx, input.name)),
      description: input.description,
      gender: input.gender,
      status: input.status,
      basePrice: input.basePrice,
      brandId: required(references.brandId),
      categoryId: required(references.categoryId),
    })
    .returning({ id: products.id, slug: products.slug });
  if (created === undefined) {
    throw new InternalError();
  }

  await replaceSports(tx, created.id, references.sportIds);
  const variantIds = await syncVariants(tx, created.id, input.variants);
  await replaceImages(tx, created.id, input.images, variantIds);
  return created;
}

export function createAdminProductsWriter(db: Database): AdminProductsWriter {
  async function create(input: CreateProductInput): Promise<string> {
    return runWrite(db, async (tx) => {
      const references = await resolveReferences(tx, input);
      assertNoUnknownReferences([
        ...references.details,
        ...findUnknownImageVariants(input.images, new Set(input.variants.map((v) => v.sku))),
      ]);
      const created = await insertProduct(tx, input, references);
      return created.id;
    });
  }

  async function update(id: string, patch: UpdateProductInput): Promise<boolean> {
    return runWrite(db, async (tx) => {
      // Row lock: two concurrent PATCHes of one product run one after the other.
      const [locked] = await tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, id))
        .for('update')
        .limit(1);
      if (locked === undefined) {
        return false;
      }

      const references = await resolveReferences(tx, patch);
      const imageProblems =
        patch.images === undefined
          ? []
          : findUnknownImageVariants(patch.images, await skusAfterUpdate(tx, id, patch));
      assertNoUnknownReferences([...references.details, ...imageProblems]);

      await tx
        .update(products)
        .set({ ...scalarChanges(patch, references), updatedAt: new Date() })
        .where(eq(products.id, id));
      if (patch.sports !== undefined) {
        await replaceSports(tx, id, references.sportIds);
      }
      const syncedVariantIds =
        patch.variants === undefined ? undefined : await syncVariants(tx, id, patch.variants);
      if (patch.images !== undefined) {
        await replaceImages(
          tx,
          id,
          patch.images,
          syncedVariantIds ?? (await loadVariantIdsBySku(tx, id)),
        );
      }
      return true;
    });
  }

  async function archive(id: string): Promise<boolean> {
    const rows = await db
      .update(products)
      .set({ status: ARCHIVED_PRODUCT_STATUS, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning({ id: products.id });
    return rows.length > 0;
  }

  return Object.freeze({ create, update, archive });
}
