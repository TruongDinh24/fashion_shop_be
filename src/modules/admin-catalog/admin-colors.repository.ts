import { and, asc, count, eq } from 'drizzle-orm';
import {
  ADMIN_CATALOG_MESSAGES,
  CATALOG_UNIQUE_CONSTRAINTS,
  IN_USE_PATHS,
} from '../../constants/admin-catalog.constants.js';
import { DEFAULT_LOCALE, type Locale } from '../../constants/catalog.constants.js';
import { SECONDARY_LOCALE } from '../../constants/admin-products.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import { colors, colorTranslations, productVariants } from '../../db/schema/index.js';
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
import type { UpdateColorInput } from './admin-colors.schemas.js';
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

/** Colors with their usage count and both labels; one color when `code` is given. */
async function loadViews(db: Queryable, code?: string): Promise<readonly AdminColorView[]> {
  const [rows, variantCounts, labelRows] = await Promise.all([
    db
      .select({ code: colors.code, hex: colors.hex, createdAt: colors.createdAt })
      .from(colors)
      .where(code === undefined ? undefined : eq(colors.code, code))
      .orderBy(asc(colors.code)),
    db
      .select({ key: productVariants.colorCode, total: count() })
      .from(productVariants)
      .groupBy(productVariants.colorCode)
      .then(toCountMap),
    db
      .select()
      .from(colorTranslations)
      .where(code === undefined ? undefined : eq(colorTranslations.colorCode, code)),
  ]);

  const labelOf = (colorCode: string, locale: Locale): string | undefined =>
    labelRows.find((row) => row.colorCode === colorCode && row.locale === locale)?.label;

  return rows.map((row) =>
    Object.freeze({
      ...row,
      variantCount: variantCounts.get(row.code) ?? 0,
      labels: Object.freeze({
        vi: labelOf(row.code, DEFAULT_LOCALE) ?? row.code,
        en: labelOf(row.code, SECONDARY_LOCALE) ?? null,
      }),
    }),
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

async function upsertLabel(
  db: Queryable,
  code: string,
  locale: Locale,
  label: string,
): Promise<void> {
  await db
    .insert(colorTranslations)
    .values({ colorCode: code, locale, label })
    .onConflictDoUpdate({
      target: [colorTranslations.colorCode, colorTranslations.locale],
      set: { label },
    });
}

/** Merge the label patch: a string sets that language's label, `null` removes the English one. */
async function applyLabelPatch(
  db: Queryable,
  code: string,
  labels: NonNullable<UpdateColorInput['labels']>,
): Promise<void> {
  if (labels.vi !== undefined) {
    await upsertLabel(db, code, DEFAULT_LOCALE, labels.vi);
  }
  if (labels.en === null) {
    await db
      .delete(colorTranslations)
      .where(
        and(eq(colorTranslations.colorCode, code), eq(colorTranslations.locale, SECONDARY_LOCALE)),
      );
  } else if (labels.en !== undefined) {
    await upsertLabel(db, code, SECONDARY_LOCALE, labels.en);
  }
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
        await tx.insert(colors).values({ code: input.code, hex: input.hex ?? null });
        await applyLabelPatch(tx, input.code, input.labels);
        return input.code;
      });
    },

    async update(code, patch) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        if (!(await lockColor(tx, code))) {
          return false;
        }
        if (patch.hex !== undefined) {
          await tx.update(colors).set({ hex: patch.hex }).where(eq(colors.code, code));
        }
        if (patch.labels !== undefined) {
          await applyLabelPatch(tx, code, patch.labels);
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
