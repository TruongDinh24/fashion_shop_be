import { asc, count, eq } from 'drizzle-orm';
import {
  ADMIN_CATALOG_MESSAGES,
  CATALOG_UNIQUE_CONSTRAINTS,
  IN_USE_PATHS,
} from '../../constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import { brands, products } from '../../db/schema/index.js';
import type { UpdateBrandInput } from './admin-brands.schemas.js';
import type { AdminBrandView } from './admin-brands.types.js';
import { toCountMap } from './admin-catalog.counts.js';
import type { AdminBrandsRepository } from './admin-catalog.entity-services.js';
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
  code: ERROR_CODES.BRAND_SLUG_TAKEN,
  message: ADMIN_CATALOG_MESSAGES.BRAND_SLUG_TAKEN,
};
const IN_USE: ConflictInfo = {
  code: ERROR_CODES.BRAND_IN_USE,
  message: ADMIN_CATALOG_MESSAGES.BRAND_IN_USE,
};
const nameRules = createNameSlugRules({
  table: brands,
  id: brands.id,
  name: brands.name,
  slug: brands.slug,
  nameTaken: {
    code: ERROR_CODES.BRAND_NAME_TAKEN,
    message: ADMIN_CATALOG_MESSAGES.BRAND_NAME_TAKEN,
  },
});
const UNIQUE_CONFLICTS: UniqueConflicts = new Map([
  [CATALOG_UNIQUE_CONSTRAINTS.BRAND_SLUG, SLUG_TAKEN],
  // A concurrent insert of the same name slips past the check; the index answers the same 409.
  [CATALOG_UNIQUE_CONSTRAINTS.BRAND_NAME, nameRules.nameConflict],
]);

/** Brands with the number of products (any status) that carry them; one brand when `id` is given. */
async function loadViews(db: Queryable, id?: string): Promise<readonly AdminBrandView[]> {
  const [rows, counts] = await Promise.all([
    db
      .select({ id: brands.id, name: brands.name, slug: brands.slug, createdAt: brands.createdAt })
      .from(brands)
      .where(id === undefined ? undefined : eq(brands.id, id))
      .orderBy(asc(brands.name), asc(brands.id)),
    db
      .select({ key: products.brandId, total: count() })
      .from(products)
      .groupBy(products.brandId)
      .then(toCountMap),
  ]);
  return rows.map((row) => Object.freeze({ ...row, productCount: counts.get(row.id) ?? 0 }));
}

async function lockBrand(db: Queryable, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: brands.id })
    .from(brands)
    .where(eq(brands.id, id))
    .for('update')
    .limit(1);
  return row !== undefined;
}

export function createAdminBrandsRepository(db: Database): AdminBrandsRepository {
  const repository: AdminBrandsRepository = {
    list: () => loadViews(db),

    async findByKey(id) {
      const [view] = await loadViews(db, id);
      return view;
    },

    async create(input) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        await nameRules.assertNameAvailable(tx, input.name);
        const slug = input.slug ?? (await nameRules.availableSlug(tx, input.name));
        const [created] = await tx
          .insert(brands)
          .values({ name: input.name, slug })
          .returning({ id: brands.id });
        return requireValue(created?.id);
      });
    },

    async update(id, patch: UpdateBrandInput) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        if (!(await lockBrand(tx, id))) {
          return false;
        }
        if (patch.name !== undefined) {
          await nameRules.assertNameAvailable(tx, patch.name, id);
        }
        await tx
          .update(brands)
          .set({
            ...(patch.name === undefined ? {} : { name: patch.name }),
            ...(patch.slug === undefined ? {} : { slug: patch.slug }),
          })
          .where(eq(brands.id, id));
        return true;
      });
    },

    async remove(id) {
      return runCatalogDelete(db, IN_USE, async (tx) => {
        if (!(await lockBrand(tx, id))) {
          return false;
        }
        const [usage] = await tx
          .select({ total: count() })
          .from(products)
          .where(eq(products.brandId, id));
        const total = usage?.total ?? 0;
        if (total > 0) {
          throw inUseError(IN_USE, [{ path: IN_USE_PATHS.PRODUCTS, count: total }]);
        }
        await tx.delete(brands).where(eq(brands.id, id));
        return true;
      });
    },
  };

  return Object.freeze(repository);
}
