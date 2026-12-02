/**
 * Database side of the import: ONE batch lookup (6 queries in parallel, whatever the number of
 * products) and the all-or-nothing insert through the shared `insertProduct`.
 */
import { inArray, sql } from 'drizzle-orm';
import { IMPORT_MESSAGES, IMPORT_SQL } from '../../constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import {
  brands,
  categories,
  colors,
  products,
  productVariants,
  sports,
} from '../../db/schema/index.js';
import { getUniqueViolationConstraint } from '../../lib/errors/error-guards.js';
import { ConflictError } from '../../lib/errors/http-errors.js';
import {
  insertProduct,
  type InsertedProduct,
} from '../admin-products/admin-products.write.repository.js';
import type {
  CatalogLookup,
  ImportItem,
  LookupRequest,
  ProductImportRepository,
} from './admin-product-import.types.js';

interface SlugRow {
  readonly id: string;
  readonly slug: string;
}

/** Runs `query` only when there is something to look up. */
async function whenAny<T>(
  values: readonly string[],
  query: (list: string[]) => Promise<readonly T[]>,
): Promise<readonly T[]> {
  return values.length === 0 ? [] : query([...values]);
}

const toIdMap = (rows: readonly SlugRow[]): ReadonlyMap<string, string> =>
  new Map(rows.map((row) => [row.slug, row.id]));

export function createProductImportRepository(db: Database): ProductImportRepository {
  async function lookup(request: LookupRequest): Promise<CatalogLookup> {
    const [brandRows, categoryRows, sportRows, colorRows, skuRows, slugRows] = await Promise.all([
      whenAny(request.brands, (list) =>
        db
          .select({ id: brands.id, slug: brands.slug })
          .from(brands)
          .where(inArray(brands.slug, list)),
      ),
      whenAny(request.categories, (list) =>
        db
          .select({ id: categories.id, slug: categories.slug })
          .from(categories)
          .where(inArray(categories.slug, list)),
      ),
      whenAny(request.sports, (list) =>
        db
          .select({ id: sports.id, slug: sports.slug })
          .from(sports)
          .where(inArray(sports.slug, list)),
      ),
      whenAny(request.colors, (list) =>
        db.select({ code: colors.code }).from(colors).where(inArray(colors.code, list)),
      ),
      whenAny(request.skus, (list) =>
        db
          .select({ sku: productVariants.sku })
          .from(productVariants)
          .where(inArray(productVariants.sku, list)),
      ),
      whenAny(request.slugs, (list) =>
        db.select({ slug: products.slug }).from(products).where(inArray(products.slug, list)),
      ),
    ]);
    return {
      brands: toIdMap(brandRows),
      categories: toIdMap(categoryRows),
      sports: toIdMap(sportRows),
      colors: new Set(colorRows.map((row) => row.code)),
      existingSkus: new Set(skuRows.map((row) => row.sku)),
      existingSlugs: new Set(slugRows.map((row) => row.slug)),
    };
  }

  async function importProducts(items: readonly ImportItem[]): Promise<readonly InsertedProduct[]> {
    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql.raw(IMPORT_SQL.STATEMENT_TIMEOUT));
        const inserted: InsertedProduct[] = [];
        // In file order, one after the other: a derived slug must see the ones inserted before.
        for (const item of items) {
          inserted.push(await insertProduct(tx, item.input, item.references));
        }
        return inserted;
      });
    } catch (error) {
      // A sku/slug taken between the pre-check and the insert: everything was rolled back.
      if (getUniqueViolationConstraint(error) !== undefined) {
        throw new ConflictError({
          code: ERROR_CODES.IMPORT_CONFLICT,
          message: IMPORT_MESSAGES.CONFLICT,
          ...(error instanceof Error ? { cause: error } : {}),
        });
      }
      throw error;
    }
  }

  return Object.freeze({ lookup, importProducts });
}
