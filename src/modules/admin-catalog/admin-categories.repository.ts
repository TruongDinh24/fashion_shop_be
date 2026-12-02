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
import { toCountMap } from './admin-catalog.counts.js';
import type { AdminCategoriesRepository } from './admin-catalog.entity-services.js';
import { createNameSlugRules } from './admin-catalog.name-slug.js';
import {
  inUseError,
  requireValue,
  runCatalogDelete,
  runCatalogWrite,
  type ConflictInfo,
  type UniqueConflicts,
} from './admin-catalog.transaction.js';
import type { Queryable } from './admin-catalog.types.js';

const SLUG_TAKEN: ConflictInfo = {
  code: ERROR_CODES.CATEGORY_SLUG_TAKEN,
  message: ADMIN_CATALOG_MESSAGES.CATEGORY_SLUG_TAKEN,
};
const IN_USE: ConflictInfo = {
  code: ERROR_CODES.CATEGORY_IN_USE,
  message: ADMIN_CATALOG_MESSAGES.CATEGORY_IN_USE,
};
/** Names are unique across the whole tree (not per parent), ignoring case and accents. */
const nameRules = createNameSlugRules({
  table: categories,
  id: categories.id,
  name: categories.name,
  slug: categories.slug,
  nameTaken: {
    code: ERROR_CODES.CATEGORY_NAME_TAKEN,
    message: ADMIN_CATALOG_MESSAGES.CATEGORY_NAME_TAKEN,
  },
});
const UNIQUE_CONFLICTS: UniqueConflicts = new Map([
  [CATALOG_UNIQUE_CONSTRAINTS.CATEGORY_SLUG, SLUG_TAKEN],
  // A concurrent write of the same name slips past the explicit check; the index answers the same 409.
  [CATALOG_UNIQUE_CONSTRAINTS.CATEGORY_NAME, nameRules.nameConflict],
]);

/** Categories with their usage counts; one category when `id` is given. */
async function loadViews(db: Queryable, id?: string): Promise<readonly AdminCategoryView[]> {
  const [rows, productCounts, childCounts] = await Promise.all([
    db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        name: categories.name,
        slug: categories.slug,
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
  ]);

  return rows.map((row) =>
    Object.freeze({
      ...row,
      productCount: productCounts.get(row.id) ?? 0,
      childCount: childCounts.get(row.id) ?? 0,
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
        await nameRules.assertNameAvailable(tx, input.name);
        const slug = input.slug ?? (await nameRules.availableSlug(tx, input.name));

        const [created] = await tx
          .insert(categories)
          .values({ parentId, sortOrder: input.sortOrder, name: input.name, slug })
          .returning({ id: categories.id });
        return requireValue(created?.id);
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
        if (patch.name !== undefined) {
          await nameRules.assertNameAvailable(tx, patch.name, id);
        }

        const changes = {
          ...(patch.parentId === undefined ? {} : { parentId: patch.parentId }),
          ...(patch.sortOrder === undefined ? {} : { sortOrder: patch.sortOrder }),
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.slug === undefined ? {} : { slug: patch.slug }),
        };
        if (Object.keys(changes).length > 0) {
          await tx.update(categories).set(changes).where(eq(categories.id, id));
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
