import { asc, count, eq } from 'drizzle-orm';
import {
  ADMIN_CATALOG_MESSAGES,
  CATALOG_UNIQUE_CONSTRAINTS,
  IN_USE_PATHS,
} from '../../constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import { colors, productVariants } from '../../db/schema/index.js';
import { toCountMap } from './admin-catalog.counts.js';
import type { AdminColorsRepository } from './admin-catalog.entity-services.js';
import {
  inUseError,
  runCatalogDelete,
  runCatalogWrite,
  type ConflictInfo,
  type UniqueConflicts,
} from './admin-catalog.transaction.js';
import type { Queryable } from './admin-catalog.types.js';
import type { AdminColorView } from './admin-colors.types.js';

const CODE_TAKEN: ConflictInfo = {
  code: ERROR_CODES.COLOR_CODE_TAKEN,
  message: ADMIN_CATALOG_MESSAGES.COLOR_CODE_TAKEN,
};
const IN_USE: ConflictInfo = {
  code: ERROR_CODES.COLOR_IN_USE,
  message: ADMIN_CATALOG_MESSAGES.COLOR_IN_USE,
};
const UNIQUE_CONFLICTS: UniqueConflicts = new Map([
  [CATALOG_UNIQUE_CONSTRAINTS.COLOR_CODE, CODE_TAKEN],
]);

/** Colors with their usage count; one color when `code` is given. */
async function loadViews(db: Queryable, code?: string): Promise<readonly AdminColorView[]> {
  const [rows, variantCounts] = await Promise.all([
    db
      .select({
        code: colors.code,
        label: colors.label,
        hex: colors.hex,
        createdAt: colors.createdAt,
      })
      .from(colors)
      .where(code === undefined ? undefined : eq(colors.code, code))
      .orderBy(asc(colors.code)),
    db
      .select({ key: productVariants.colorCode, total: count() })
      .from(productVariants)
      .groupBy(productVariants.colorCode)
      .then(toCountMap),
  ]);

  return rows.map((row) =>
    Object.freeze({ ...row, variantCount: variantCounts.get(row.code) ?? 0 }),
  );
}

async function lockColor(db: Queryable, code: string): Promise<boolean> {
  const [row] = await db
    .select({ code: colors.code })
    .from(colors)
    .where(eq(colors.code, code))
    .for('update')
    .limit(1);
  return row !== undefined;
}

export function createAdminColorsRepository(db: Database): AdminColorsRepository {
  const repository: AdminColorsRepository = {
    list: () => loadViews(db),

    async findByKey(code) {
      const [view] = await loadViews(db, code);
      return view;
    },

    async create(input) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        await tx
          .insert(colors)
          .values({ code: input.code, label: input.label, hex: input.hex ?? null });
        return input.code;
      });
    },

    async update(code, patch) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        if (!(await lockColor(tx, code))) {
          return false;
        }
        const changes = {
          ...(patch.hex === undefined ? {} : { hex: patch.hex }),
          ...(patch.label === undefined ? {} : { label: patch.label }),
        };
        if (Object.keys(changes).length > 0) {
          await tx.update(colors).set(changes).where(eq(colors.code, code));
        }
        return true;
      });
    },

    async remove(code) {
      return runCatalogDelete(db, IN_USE, async (tx) => {
        if (!(await lockColor(tx, code))) {
          return false;
        }
        const [usage] = await tx
          .select({ total: count() })
          .from(productVariants)
          .where(eq(productVariants.colorCode, code));
        const total = usage?.total ?? 0;
        if (total > 0) {
          throw inUseError(IN_USE, [{ path: IN_USE_PATHS.VARIANTS, count: total }]);
        }
        await tx.delete(colors).where(eq(colors.code, code));
        return true;
      });
    },
  };

  return Object.freeze(repository);
}
