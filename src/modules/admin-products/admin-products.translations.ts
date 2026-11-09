import { and, eq, like, or } from 'drizzle-orm';
import {
  ADMIN_PRODUCT_MESSAGES,
  EMPTY_SLUG_CODE,
  MISSING_TRANSLATION_NAME_CODE,
  REFERENCE_FIELDS,
  SLUG_RULES,
} from '../../constants/admin-products.constants.js';
import { LOCALES, type Locale } from '../../constants/catalog.constants.js';
import { productTranslations } from '../../db/schema/index.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import { slugify, uniqueSlug } from '../../lib/slug.js';
import { referenceDetail } from './admin-products.references.js';
import type { CreateProductInput, UpdateProductInput } from './admin-products.schemas.js';
import type { Queryable } from './admin-products.types.js';

type NewTranslations = CreateProductInput['translations'];
type TranslationPatches = NonNullable<UpdateProductInput['translations']>;

function failAt(locale: Locale, field: string, message: string, code: string): never {
  throw new UnprocessableEntityError({
    details: [referenceDetail([REFERENCE_FIELDS.TRANSLATIONS, locale, field], message, code)],
  });
}

/**
 * Slug for a name in one language: the name's slug, or `-2`, `-3` ... when taken.
 * A concurrent insert can still win the same slug; the unique constraint then answers 409.
 */
async function availableSlug(db: Queryable, locale: Locale, name: string): Promise<string> {
  const base = slugify(name)
    .slice(0, SLUG_RULES.BASE_MAX_LENGTH)
    .replace(SLUG_RULES.EDGE_SEPARATORS, '');
  if (base === '') {
    return failAt(locale, 'slug', ADMIN_PRODUCT_MESSAGES.SLUG_NOT_DERIVABLE, EMPTY_SLUG_CODE);
  }
  const rows = await db
    .select({ slug: productTranslations.slug })
    .from(productTranslations)
    .where(
      and(
        eq(productTranslations.locale, locale),
        or(
          eq(productTranslations.slug, base),
          like(productTranslations.slug, `${base}${SLUG_RULES.SEPARATOR}%`),
        ),
      ),
    );
  return uniqueSlug(base, new Set(rows.map((row) => row.slug)));
}

/** Insert the translations of a new product (Vietnamese plus the optional ones). */
export async function insertTranslations(
  db: Queryable,
  productId: string,
  translations: NewTranslations,
): Promise<void> {
  const rows: (typeof productTranslations.$inferInsert)[] = [];
  for (const locale of LOCALES) {
    const text = translations[locale];
    if (text !== undefined) {
      rows.push({
        productId,
        locale,
        name: text.name,
        slug: text.slug ?? (await availableSlug(db, locale, text.name)),
        description: text.description,
      });
    }
  }
  await db.insert(productTranslations).values(rows);
}

/**
 * Merge translation patches into a product. An existing language is updated field by field
 * (the slug only changes when one is given: URLs stay stable when a name is edited); a
 * language without a row is created and then needs a name; `null` removes a language.
 */
export async function applyTranslationPatch(
  db: Queryable,
  productId: string,
  patches: TranslationPatches,
): Promise<void> {
  for (const locale of LOCALES) {
    const patch = patches[locale];
    if (patch === undefined) {
      continue;
    }

    const where = and(
      eq(productTranslations.productId, productId),
      eq(productTranslations.locale, locale),
    );
    if (patch === null) {
      await db.delete(productTranslations).where(where);
      continue;
    }

    const [existing] = await db.select().from(productTranslations).where(where).limit(1);
    if (existing !== undefined) {
      await db
        .update(productTranslations)
        .set({
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.slug === undefined ? {} : { slug: patch.slug }),
          ...(patch.description === undefined ? {} : { description: patch.description }),
        })
        .where(where);
      continue;
    }

    if (patch.name === undefined) {
      failAt(
        locale,
        'name',
        ADMIN_PRODUCT_MESSAGES.NAME_REQUIRED_FOR_NEW_TRANSLATION,
        MISSING_TRANSLATION_NAME_CODE,
      );
    }
    await db.insert(productTranslations).values({
      productId,
      locale,
      name: patch.name,
      slug: patch.slug ?? (await availableSlug(db, locale, patch.name)),
      description: patch.description ?? '',
    });
  }
}
