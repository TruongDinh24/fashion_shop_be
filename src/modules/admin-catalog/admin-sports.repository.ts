import { asc, count, eq } from 'drizzle-orm';
import {
  ADMIN_CATALOG_MESSAGES,
  CATALOG_UNIQUE_CONSTRAINTS,
  IN_USE_PATHS,
} from '../../constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { Database } from '../../db/client.js';
import { productSports, sports } from '../../db/schema/index.js';
import { toCountMap } from './admin-catalog.counts.js';
import type { AdminSportsRepository } from './admin-catalog.entity-services.js';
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
import type { AdminSportView } from './admin-sports.types.js';
import { sportTranslationStore } from './admin-sports.translations.js';

const SLUG_TAKEN: ConflictInfo = {
  code: ERROR_CODES.SPORT_SLUG_TAKEN,
  message: ADMIN_CATALOG_MESSAGES.SPORT_SLUG_TAKEN,
};
const IN_USE: ConflictInfo = {
  code: ERROR_CODES.SPORT_IN_USE,
  message: ADMIN_CATALOG_MESSAGES.SPORT_IN_USE,
};
const UNIQUE_CONFLICTS: UniqueConflicts = new Map([
  [CATALOG_UNIQUE_CONSTRAINTS.SPORT_SLUG, SLUG_TAKEN],
]);

/** Sports with their usage count and both languages; one sport when `id` is given. */
async function loadViews(db: Queryable, id?: string): Promise<readonly AdminSportView[]> {
  const [rows, productCounts, translationRows] = await Promise.all([
    db
      .select({ id: sports.id, createdAt: sports.createdAt })
      .from(sports)
      .where(id === undefined ? undefined : eq(sports.id, id))
      .orderBy(asc(sports.createdAt), asc(sports.id)),
    db
      .select({ key: productSports.sportId, total: count() })
      .from(productSports)
      .groupBy(productSports.sportId)
      .then(toCountMap),
    sportTranslationStore.listRows(db, id),
  ]);
  const translations = groupTranslations(translationRows);

  return rows.map((row) =>
    Object.freeze({
      ...row,
      productCount: productCounts.get(row.id) ?? 0,
      translations: translations.get(row.id) ?? NO_TRANSLATIONS,
    }),
  );
}

async function lockSport(db: Queryable, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: sports.id })
    .from(sports)
    .where(eq(sports.id, id))
    .for('update')
    .limit(1);
  return row !== undefined;
}

export function createAdminSportsRepository(db: Database): AdminSportsRepository {
  const repository: AdminSportsRepository = {
    list: () => loadViews(db),

    async findByKey(id) {
      const [view] = await loadViews(db, id);
      return view;
    },

    async create(input) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        const [created] = await tx.insert(sports).values({}).returning({ id: sports.id });
        const id = requireValue(created?.id);
        await insertTranslations(sportTranslationStore, tx, id, input.translations);
        return id;
      });
    },

    async update(id, patch) {
      return runCatalogWrite(db, UNIQUE_CONFLICTS, async (tx) => {
        if (!(await lockSport(tx, id))) {
          return false;
        }
        await applyTranslationPatch(sportTranslationStore, tx, id, patch.translations);
        return true;
      });
    },

    async remove(id) {
      return runCatalogDelete(db, IN_USE, async (tx) => {
        if (!(await lockSport(tx, id))) {
          return false;
        }
        const [usage] = await tx
          .select({ total: count() })
          .from(productSports)
          .where(eq(productSports.sportId, id));
        const total = usage?.total ?? 0;
        if (total > 0) {
          throw inUseError(IN_USE, [{ path: IN_USE_PATHS.PRODUCTS, count: total }]);
        }
        await tx.delete(sports).where(eq(sports.id, id));
        return true;
      });
    },
  };

  return Object.freeze(repository);
}
