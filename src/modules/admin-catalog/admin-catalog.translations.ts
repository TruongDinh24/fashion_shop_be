import {
  ADMIN_PRODUCT_MESSAGES,
  MISSING_TRANSLATION_NAME_CODE,
  NO_TEXT,
} from '../../constants/admin-products.constants.js';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../../constants/catalog.constants.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import { uniqueSlug } from '../../lib/slug.js';
import { referenceDetail } from '../admin-products/admin-products.references.js';
import type { TranslationsInput, TranslationsPatch } from './admin-catalog.schemas.js';
import { deriveSlugBase, translationPath } from './admin-catalog.slugs.js';
import type { NameSlug, NameSlugTranslations, Queryable } from './admin-catalog.types.js';

/** One stored translation, tagged with the id of the entity it belongs to. */
export interface TranslationRow extends NameSlug {
  readonly id: string;
  readonly locale: Locale;
}

/**
 * The table behind the translations of one entity (categories, sports). The shared logic below
 * only talks to this interface, so each entity just says how to read and write its own table.
 */
export interface TranslationStore {
  /** Slugs in `locale` that equal `base` or start with `base-` (collision candidates). */
  takenSlugs(db: Queryable, locale: Locale, base: string): Promise<ReadonlySet<string>>;
  insert(db: Queryable, row: TranslationRow): Promise<void>;
  find(db: Queryable, id: string, locale: Locale): Promise<NameSlug | undefined>;
  update(db: Queryable, id: string, locale: Locale, changes: Partial<NameSlug>): Promise<void>;
  remove(db: Queryable, id: string, locale: Locale): Promise<void>;
  /** Every translation row, or the rows of one entity. */
  listRows(db: Queryable, id?: string): Promise<readonly TranslationRow[]>;
}

/**
 * Slug for a name in one language: the name's slug, or `-2`, `-3` ... when taken. A concurrent
 * insert can still win the same slug; the unique constraint then answers 409.
 */
async function availableSlug(
  store: TranslationStore,
  db: Queryable,
  locale: Locale,
  name: string,
): Promise<string> {
  const base = deriveSlugBase(name, translationPath(locale, 'slug'));
  return uniqueSlug(base, await store.takenSlugs(db, locale, base));
}

/** Insert the translations of a new entity (Vietnamese plus the optional ones). */
export async function insertTranslations(
  store: TranslationStore,
  db: Queryable,
  id: string,
  translations: TranslationsInput,
): Promise<void> {
  for (const locale of LOCALES) {
    const text = translations[locale];
    if (text !== undefined) {
      const slug = text.slug ?? (await availableSlug(store, db, locale, text.name));
      await store.insert(db, { id, locale, name: text.name, slug });
    }
  }
}

/**
 * Merge translation patches into an entity. An existing language is updated field by field (the
 * slug only changes when one is given: URLs stay stable when a name is edited); a language
 * without a row is created and then needs a name; `null` removes a language.
 */
export async function applyTranslationPatch(
  store: TranslationStore,
  db: Queryable,
  id: string,
  patches: TranslationsPatch,
): Promise<void> {
  for (const locale of LOCALES) {
    const patch = patches[locale];
    if (patch === undefined) {
      continue;
    }
    if (patch === null) {
      await store.remove(db, id, locale);
      continue;
    }

    const existing = await store.find(db, id, locale);
    if (existing !== undefined) {
      const changes: Partial<NameSlug> = {
        ...(patch.name === undefined ? {} : { name: patch.name }),
        ...(patch.slug === undefined ? {} : { slug: patch.slug }),
      };
      if (Object.keys(changes).length > 0) {
        await store.update(db, id, locale, changes);
      }
      continue;
    }

    if (patch.name === undefined) {
      throw new UnprocessableEntityError({
        details: [
          referenceDetail(
            translationPath(locale, 'name'),
            ADMIN_PRODUCT_MESSAGES.NAME_REQUIRED_FOR_NEW_TRANSLATION,
            MISSING_TRANSLATION_NAME_CODE,
          ),
        ],
      });
    }
    const slug = patch.slug ?? (await availableSlug(store, db, locale, patch.name));
    await store.insert(db, { id, locale, name: patch.name, slug });
  }
}

const MISSING_TEXT: NameSlug = Object.freeze({ name: NO_TEXT, slug: NO_TEXT });

/** Group stored rows into the `{ vi, en }` shape of the admin views, per entity id. */
export function groupTranslations(
  rows: readonly TranslationRow[],
): ReadonlyMap<string, NameSlugTranslations> {
  const defaults = new Map<string, NameSlug>();
  const secondary = new Map<string, NameSlug>();
  for (const row of rows) {
    const target = row.locale === DEFAULT_LOCALE ? defaults : secondary;
    target.set(row.id, Object.freeze({ name: row.name, slug: row.slug }));
  }

  const ids = new Set([...defaults.keys(), ...secondary.keys()]);
  return new Map(
    [...ids].map((id): [string, NameSlugTranslations] => [
      id,
      Object.freeze({ vi: defaults.get(id) ?? MISSING_TEXT, en: secondary.get(id) ?? null }),
    ]),
  );
}

/** Translations for an entity that has none stored (should not happen: `vi` is mandatory). */
export const NO_TRANSLATIONS: NameSlugTranslations = Object.freeze({
  vi: MISSING_TEXT,
  en: null,
});
