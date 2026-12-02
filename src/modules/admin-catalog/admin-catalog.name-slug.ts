import { and, eq, like, ne, or } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { NAME_FIELD } from '../../constants/admin-catalog.constants.js';
import { SLUG_RULES } from '../../constants/admin-products.constants.js';
import { foldedName } from '../../db/folded-name.js';
import { uniqueSlug } from '../../lib/slug.js';
import { nameTakenConflict } from './admin-catalog.names.js';
import { deriveSlugBase } from './admin-catalog.slugs.js';
import { conflictError, type ConflictInfo } from './admin-catalog.transaction.js';
import type { Queryable } from './admin-catalog.types.js';

type TextColumn = AnyPgColumn<{ data: string; notNull: true }>;

/** The table and columns behind an entity that has a unique name and slug (brand, category, sport). */
export interface NameSlugSpec {
  readonly table: PgTable;
  readonly id: TextColumn;
  readonly name: TextColumn;
  readonly slug: TextColumn;
  /** The entity's `*_NAME_TAKEN` code and message. */
  readonly nameTaken: ConflictInfo;
}

export interface NameSlugRules {
  /** The 409 for a taken name, with a detail at `name`. Also what the unique name index maps to. */
  readonly nameConflict: ConflictInfo;
  /**
   * 409 `*_NAME_TAKEN` when another row has the same name ignoring case and accents. `ownId` is
   * excluded, so renaming a row to its own name (or re-casing it) is allowed. A concurrent write is
   * still caught by the unique name index.
   */
  assertNameAvailable(db: Queryable, name: string, ownId?: string): Promise<void>;
  /**
   * The slug of a name, or `-2`, `-3` ... when taken. A concurrent insert can still win the same
   * slug; the unique constraint then answers 409.
   */
  availableSlug(db: Queryable, name: string): Promise<string>;
}

export function createNameSlugRules(spec: NameSlugSpec): NameSlugRules {
  const nameConflict = nameTakenConflict(spec.nameTaken, [NAME_FIELD]);

  const rules: NameSlugRules = {
    nameConflict,

    async assertNameAvailable(db, name, ownId) {
      const [clash] = await db
        .select({ id: spec.id })
        .from(spec.table)
        .where(
          and(
            eq(foldedName(spec.name), foldedName(name)),
            ownId === undefined ? undefined : ne(spec.id, ownId),
          ),
        )
        .limit(1);
      if (clash !== undefined) {
        throw conflictError(nameConflict);
      }
    },

    async availableSlug(db, name) {
      const base = deriveSlugBase(name, [NAME_FIELD]);
      const rows = await db
        .select({ slug: spec.slug })
        .from(spec.table)
        .where(or(eq(spec.slug, base), like(spec.slug, `${base}${SLUG_RULES.SEPARATOR}%`)));
      return uniqueSlug(base, new Set(rows.map((row) => row.slug)));
    },
  };

  return Object.freeze(rules);
}
