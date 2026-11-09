import { and, eq, like, or } from 'drizzle-orm';
import { SLUG_RULES } from '../../constants/admin-products.constants.js';
import type { Locale } from '../../constants/catalog.constants.js';
import { sportTranslations } from '../../db/schema/index.js';
import type { TranslationStore } from './admin-catalog.translations.js';

const textOf = (sportId: string, locale: Locale) =>
  and(eq(sportTranslations.sportId, sportId), eq(sportTranslations.locale, locale));

/** Reads and writes `sport_translations` for the shared translation logic. */
const store: TranslationStore = {
  async takenSlugs(db, locale, base) {
    const rows = await db
      .select({ slug: sportTranslations.slug })
      .from(sportTranslations)
      .where(
        and(
          eq(sportTranslations.locale, locale),
          or(
            eq(sportTranslations.slug, base),
            like(sportTranslations.slug, `${base}${SLUG_RULES.SEPARATOR}%`),
          ),
        ),
      );
    return new Set(rows.map((row) => row.slug));
  },

  async insert(db, row) {
    await db.insert(sportTranslations).values({
      sportId: row.id,
      locale: row.locale,
      name: row.name,
      slug: row.slug,
    });
  },

  async find(db, id, locale) {
    const [row] = await db
      .select({ name: sportTranslations.name, slug: sportTranslations.slug })
      .from(sportTranslations)
      .where(textOf(id, locale))
      .limit(1);
    return row;
  },

  async update(db, id, locale, changes) {
    await db.update(sportTranslations).set(changes).where(textOf(id, locale));
  },

  async remove(db, id, locale) {
    await db.delete(sportTranslations).where(textOf(id, locale));
  },

  async listRows(db, id) {
    const rows = await db
      .select()
      .from(sportTranslations)
      .where(id === undefined ? undefined : eq(sportTranslations.sportId, id));
    return rows.map((row) => ({
      id: row.sportId,
      locale: row.locale,
      name: row.name,
      slug: row.slug,
    }));
  },
};

export const sportTranslationStore: TranslationStore = Object.freeze(store);
