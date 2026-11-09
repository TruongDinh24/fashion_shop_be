import { and, eq, like, or } from 'drizzle-orm';
import { SLUG_RULES } from '../../constants/admin-products.constants.js';
import type { Locale } from '../../constants/catalog.constants.js';
import { categoryTranslations } from '../../db/schema/index.js';
import type { TranslationStore } from './admin-catalog.translations.js';

const textOf = (categoryId: string, locale: Locale) =>
  and(eq(categoryTranslations.categoryId, categoryId), eq(categoryTranslations.locale, locale));

/** Reads and writes `category_translations` for the shared translation logic. */
const store: TranslationStore = {
  async takenSlugs(db, locale, base) {
    const rows = await db
      .select({ slug: categoryTranslations.slug })
      .from(categoryTranslations)
      .where(
        and(
          eq(categoryTranslations.locale, locale),
          or(
            eq(categoryTranslations.slug, base),
            like(categoryTranslations.slug, `${base}${SLUG_RULES.SEPARATOR}%`),
          ),
        ),
      );
    return new Set(rows.map((row) => row.slug));
  },

  async insert(db, row) {
    await db.insert(categoryTranslations).values({
      categoryId: row.id,
      locale: row.locale,
      name: row.name,
      slug: row.slug,
    });
  },

  async find(db, id, locale) {
    const [row] = await db
      .select({ name: categoryTranslations.name, slug: categoryTranslations.slug })
      .from(categoryTranslations)
      .where(textOf(id, locale))
      .limit(1);
    return row;
  },

  async update(db, id, locale, changes) {
    await db.update(categoryTranslations).set(changes).where(textOf(id, locale));
  },

  async remove(db, id, locale) {
    await db.delete(categoryTranslations).where(textOf(id, locale));
  },

  async listRows(db, id) {
    const rows = await db
      .select()
      .from(categoryTranslations)
      .where(id === undefined ? undefined : eq(categoryTranslations.categoryId, id));
    return rows.map((row) => ({
      id: row.categoryId,
      locale: row.locale,
      name: row.name,
      slug: row.slug,
    }));
  },
};

export const categoryTranslationStore: TranslationStore = Object.freeze(store);
