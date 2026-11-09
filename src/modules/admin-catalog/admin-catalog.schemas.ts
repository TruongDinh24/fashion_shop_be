/** Building blocks shared by the brand, category, sport and color request schemas. */
import { z } from 'zod';
import {
  EMPTY_SLUG_CODE,
  ADMIN_PRODUCT_MESSAGES,
} from '../../constants/admin-products.constants.js';
import {
  ADMIN_CATALOG_LIMITS,
  ADMIN_CATALOG_MESSAGES,
  ADMIN_CATALOG_PARAMS,
} from '../../constants/admin-catalog.constants.js';
import { CATALOG_LIMITS, SLUG_PATTERN } from '../../constants/catalog.constants.js';
import { slugify } from '../../lib/slug.js';

export const slugSchema = z.string().max(CATALOG_LIMITS.SLUG_MAX).regex(SLUG_PATTERN);
export const nameSchema = z.string().trim().min(1).max(ADMIN_CATALOG_LIMITS.NAME_MAX);
export const sortOrderSchema = z.number().int().min(0).max(ADMIN_CATALOG_LIMITS.INT_MAX);

type DefinedValue = string | number | boolean | object | null | undefined;

/** True when at least one property is present (an explicit `null` counts as present). */
export function hasAnyValue(value: object): boolean {
  return Object.values(value as Readonly<Record<string, DefinedValue>>).some(
    (entry) => entry !== undefined,
  );
}

/** Refinement options: a name must contain a letter or digit when the slug is derived from it. */
export const SLUG_DERIVABLE: {
  message: string;
  path: string[];
  params: { code: string };
} = {
  message: ADMIN_PRODUCT_MESSAGES.SLUG_NOT_DERIVABLE,
  path: ['slug'],
  params: { code: EMPTY_SLUG_CODE },
};

export function isSlugDerivable(value: {
  readonly name: string;
  readonly slug?: string | undefined;
}): boolean {
  return value.slug !== undefined || slugify(value.name) !== '';
}

/** Text of one language. Without an explicit slug one is derived from the name. */
export const nameSlugSchema = z
  .strictObject({ name: nameSchema, slug: slugSchema.optional() })
  .refine(isSlugDerivable, SLUG_DERIVABLE);

export const nameSlugPatchSchema = z
  .strictObject({ name: nameSchema.optional(), slug: slugSchema.optional() })
  .refine(hasAnyValue, { message: ADMIN_CATALOG_MESSAGES.EMPTY_TRANSLATION_UPDATE });

/** Create body part: Vietnamese is required, English optional (language keys mirror `LOCALES`). */
export const translationsSchema = z.strictObject({
  vi: nameSlugSchema,
  en: nameSlugSchema.optional(),
});

/** Update body part: `en: null` removes the English text, the default language cannot be removed. */
export const translationsPatchSchema = z
  .strictObject({
    vi: nameSlugPatchSchema.optional(),
    en: nameSlugPatchSchema.nullable().optional(),
  })
  .refine(hasAnyValue, { message: ADMIN_CATALOG_MESSAGES.EMPTY_TRANSLATION_UPDATE });

/** `/:id` of brands, categories and sports, exposed to the controller as `key`. */
export const idParamsSchema = z
  .object({ [ADMIN_CATALOG_PARAMS.ID]: z.uuid() })
  .transform((params) => ({ key: params[ADMIN_CATALOG_PARAMS.ID] }));

export type NameSlugInput = z.output<typeof nameSlugSchema>;
export type NameSlugPatch = z.output<typeof nameSlugPatchSchema>;
export type TranslationsInput = z.output<typeof translationsSchema>;
export type TranslationsPatch = z.output<typeof translationsPatchSchema>;
