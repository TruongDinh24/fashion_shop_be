import { asc, count, eq, isNotNull } from 'drizzle-orm';
import {
  ADMIN_CATALOG_MESSAGES,
  CATALOG_UNIQUE_CONSTRAINTS,
  IN_USE_PATHS,
} from '../../constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import { categories, products } from '../../db/schema/index.js';
import type { AdminCategoryView } from './admin-categories.types.js';
import { assertValidCategoryParent } from './admin-categories.rules.js';
import { categoryTranslationStore } from './admin-categories.translations.js';
import { toCountMap } from './admin-catalog.counts.js';
import type { AdminCategoriesRepository } from './admin-catalog.entity-services.js';
import {
  inUseError,
  requireValue,
  runCatalogDelete,
  runCatalogWrite,
  type ConflictInfo,
  type UniqueConflicts,
} from './admin-catalog.transaction.js';
import {
  applyTranslationPatch,
  groupTranslations,
  insertTranslations,
  NO_TRANSLATIONS,
} from './admin-catalog.translations.js';
import type { Queryable } from './admin-catalog.types.js';

const SLUG_TAKEN: ConflictInfo = {
  code: ERROR_CODES.CATEGORY_SLUG_TAKEN,
  message: ADMIN_CATALOG_MESSAGES.CATEGORY_SLUG_TAKEN,
};
const IN_USE: ConflictInfo = {
  code: ERROR_CODES.CATEGORY_IN_USE,
  message: ADMIN_CATALOG_MESSAGES.CATEGORY_IN_USE,
};
const UNIQUE_CONFLICTS: UniqueConflicts = new Map([
  [CATALOG_UNIQUE_CONSTRAINTS.CATEGORY_SLUG, SLUG_TAKEN],
]);

/** Categories with their usage counts and both languages; one category when `id` is given. */
async function loadViews(db: Queryable, id?: string): Promise<readonly AdminCategoryView[]> {
  const [rows, productCounts, childCounts, translationRows] = await Promise.all([
    db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        sortOrder: categories.sortOrder,
        createdAt: categories.createdAt,
      })
      .from(categories)
      .where(id === undefined ? undefined : eq(categories.id, id))
      .orderBy(asc(categories.sortOrder), asc(categories.createdAt), asc(categories.id)),
    db
      .select({ key: products.categoryId, total: count() })
      .from(products)
      .groupBy(products.categoryId)
      .then(toCountMap),
    db
      .select({ key: categories.parentId, total: count() })
      .from(categories)
      .where(isNotNull(categories.parentId))
      .groupBy(categories.parentId)
      .then(toCountMap),
    categoryTranslationStore.listRows(db, id),
  ]);
  const translations = groupTranslations(translationRows);

  return rows.map((row) =>
    Object.freeze({
      ...row,
      productCount: productCounts.get(row.id) ?? 0,
      childCount: childCounts.get(row.id) ?? 0,
      translations: translations.get(row.id) ?? NO_TRANSLATIONS,
    }),
  );
}

async function lockCategory(db: Queryable, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, id))
    .for('update')
    .limit(1);
  return row !== undefined;
}

async function countChildren(db: Queryable, id: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(categories)
    .where(eq(categories.parentId, id));
  return row?.total ?? 0;
}

/**
 * Check a requested parent against the stored tree (two levels, no self-parent, no cycle) inside
 * the write transaction. Throws 422 `CATEGORY_PARENT_INVALID`.
 */
async function assertParentAllowed(
  db: Queryable,
  categoryId: string | undefined,
  requestedParentId: string | null,
): Promise<void> {
  const [parent] =
    requestedParentId === null
      ? []
      : await db
          .select({ id: categories.id, parentId: categories.parentId })
          .from(categories)
          .where(eq(categories.id, requestedParentId))
          .limit(1);
  assertValidCategoryParent({
    categoryId,
    requestedParentId,
    parent,
    childCount: categoryId === undefined ? 0 : await countChildren(db, categoryId),
  });
}

export function createAdminCategoriesRepository(db: Database): AdminCategoriesRepository {
  const repository: AdminCategoriesRepository = {
    list: () => loadViews(db),

    async findByKey(id) {
      const [view] = await loadViews(db, id);
      return view;
    },

    async create(input) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        const parentId = input.parentId ?? null;
        await assertParentAllowed(tx, undefined, parentId);

        const [created] = await tx
          .insert(categories)
          .values({ parentId, sortOrder: input.sortOrder })
          .returning({ id: categories.id });
        const id = requireValue(created?.id);
        await insertTranslations(categoryTranslationStore, tx, id, input.translations);
        return id;
      });
    },

    async update(id, patch) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        // Row lock: concurrent edits of one category (or its place in the tree) queue up.
        if (!(await lockCategory(tx, id))) {
          return false;
        }
        if (patch.parentId !== undefined) {
          await assertParentAllowed(tx, id, patch.parentId);
        }

        const changes = {
          ...(patch.parentId === undefined ? {} : { parentId: patch.parentId }),
          ...(patch.sortOrder === undefined ? {} : { sortOrder: patch.sortOrder }),
        };
        if (Object.keys(changes).length > 0) {
          await tx.update(categories).set(changes).where(eq(categories.id, id));
        }
        if (patch.translations !== undefined) {
          await applyTranslationPatch(categoryTranslationStore, tx, id, patch.translations);
        }
        return true;
      });
    },

    async remove(id) {
      return runCatalogDelete(db, IN_USE, async (tx) => {
        if (!(await lockCategory(tx, id))) {
          return false;
        }
        const [productUsage] = await tx
          .select({ total: count() })
          .from(products)
          .where(eq(products.categoryId, id));
        const usages = [
          { path: IN_USE_PATHS.PRODUCTS, count: productUsage?.total ?? 0 },
          { path: IN_USE_PATHS.CHILDREN, count: await countChildren(tx, id) },
        ];
        if (usages.some((usage) => usage.count > 0)) {
          throw inUseError(IN_USE, usages);
        }
        await tx.delete(categories).where(eq(categories.id, id));
        return true;
      });
    },
  };

  return Object.freeze(repository);
}
