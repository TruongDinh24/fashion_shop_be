import { z } from 'zod';
import {
  ADMIN_PRODUCT_ID_PARAM,
  ADMIN_PRODUCT_LIMITS,
  ADMIN_PRODUCT_MESSAGES,
  ADMIN_PRODUCT_QUERY_PARAMS,
  ADMIN_PRODUCT_SORTS,
  DEFAULT_ADMIN_PRODUCT_SORT,
  DUPLICATE_ITEM_CODE,
  EMPTY_SLUG_CODE,
  IMAGE_REFERENCE_PATTERN,
} from '../../constants/admin-products.constants.js';
import {
  CATALOG_LIMITS,
  DEFAULT_PRODUCT_STATUS,
  PAGINATION,
  PRODUCT_GENDERS,
  PRODUCT_STATUSES,
  SLUG_PATTERN,
} from '../../constants/catalog.constants.js';
import { slugify } from '../../lib/slug.js';
import { langSchema } from '../products/products.schemas.js';

const slugSchema = z.string().max(CATALOG_LIMITS.SLUG_MAX).regex(SLUG_PATTERN);
const nameSchema = z.string().trim().min(1).max(ADMIN_PRODUCT_LIMITS.NAME_MAX);
const descriptionSchema = z.string().trim().max(ADMIN_PRODUCT_LIMITS.DESCRIPTION_MAX);
const skuSchema = z.string().trim().min(1).max(ADMIN_PRODUCT_LIMITS.SKU_MAX);
const wholeNumberSchema = z.number().int().min(0).max(ADMIN_PRODUCT_LIMITS.INT_MAX);

type DefinedValue = string | number | boolean | object | null | undefined;

/** True when at least one property is present (an explicit `null` counts as present). */
function hasAnyValue(value: object): boolean {
  return Object.values(value as Readonly<Record<string, DefinedValue>>).some(
    (entry) => entry !== undefined,
  );
}

/* ------------------------------------------------------------------ translations */

/**
 * Text of one language. Without an explicit slug one is derived from the name, so the name
 * must contain at least one letter or digit. Language keys mirror `LOCALES`.
 */
const translationSchema = z
  .strictObject({
    name: nameSchema,
    slug: slugSchema.optional(),
    description: descriptionSchema.default(''),
  })
  .refine((translation) => translation.slug !== undefined || slugify(translation.name) !== '', {
    message: ADMIN_PRODUCT_MESSAGES.SLUG_NOT_DERIVABLE,
    path: ['slug'],
    params: { code: EMPTY_SLUG_CODE },
  });

const translationPatchSchema = z
  .strictObject({
    name: nameSchema.optional(),
    slug: slugSchema.optional(),
    description: descriptionSchema.optional(),
  })
  .refine(hasAnyValue, { message: ADMIN_PRODUCT_MESSAGES.EMPTY_TRANSLATION_UPDATE });

/* ------------------------------------------------------------------- collections */

const variantSchema = z.strictObject({
  sku: skuSchema,
  size: z.string().trim().min(1).max(CATALOG_LIMITS.SIZE_MAX),
  /** Code of an existing color (`black`). */
  color: z.string().trim().toLowerCase().min(1).max(CATALOG_LIMITS.COLOR_MAX),
  /** Whole VND; `null` or absent means "use the product's base price". */
  price: wholeNumberSchema.nullable().optional(),
  stockQuantity: wholeNumberSchema.default(0),
});

const imageSchema = z.strictObject({
  url: z
    .string()
    .trim()
    .min(1)
    .max(ADMIN_PRODUCT_LIMITS.IMAGE_URL_MAX)
    .regex(IMAGE_REFERENCE_PATTERN),
  alt: z.string().trim().max(ADMIN_PRODUCT_LIMITS.IMAGE_ALT_MAX).default(''),
  /** Defaults to the index in the array. The lowest position is the primary image. */
  position: wholeNumberSchema.optional(),
  /** Sku of one of the product's variants when the image shows that variant. */
  variantSku: skuSchema.optional(),
});

const variantsSchema = z
  .array(variantSchema)
  .max(ADMIN_PRODUCT_LIMITS.MAX_VARIANTS)
  .superRefine((variants, context) => {
    const skus = new Set<string>();
    const combinations = new Set<string>();
    variants.forEach((variant, index) => {
      if (skus.has(variant.sku)) {
        context.addIssue({
          code: 'custom',
          message: ADMIN_PRODUCT_MESSAGES.DUPLICATE_SKU,
          path: [index, 'sku'],
          params: { code: DUPLICATE_ITEM_CODE },
        });
      }
      skus.add(variant.sku);

      const combination = JSON.stringify([variant.size, variant.color]);
      if (combinations.has(combination)) {
        context.addIssue({
          code: 'custom',
          message: ADMIN_PRODUCT_MESSAGES.DUPLICATE_VARIANT_COMBINATION,
          path: [index, 'size'],
          params: { code: DUPLICATE_ITEM_CODE },
        });
      }
      combinations.add(combination);
    });
  });

const sportsSchema = z
  .array(slugSchema)
  .max(ADMIN_PRODUCT_LIMITS.MAX_SPORTS)
  .refine((sports) => new Set(sports).size === sports.length, {
    message: ADMIN_PRODUCT_MESSAGES.DUPLICATE_SPORT,
    params: { code: DUPLICATE_ITEM_CODE },
  });

const imagesSchema = z.array(imageSchema).max(ADMIN_PRODUCT_LIMITS.MAX_IMAGES);

/* ------------------------------------------------------------------------ bodies */

/**
 * POST /admin/products body. Brand, category and sports are referenced by their
 * default-language (Vietnamese) slug, colors by code. Anything the server owns
 * (id, timestamps) is rejected by the strict object.
 */
export const createProductBodySchema = z.strictObject({
  gender: z.enum(PRODUCT_GENDERS),
  status: z.enum(PRODUCT_STATUSES).default(DEFAULT_PRODUCT_STATUS),
  /** Whole VND. */
  basePrice: wholeNumberSchema,
  brand: slugSchema,
  category: slugSchema,
  translations: z.strictObject({
    vi: translationSchema,
    en: translationSchema.optional(),
  }),
  sports: sportsSchema.default([]),
  variants: variantsSchema.default([]),
  images: imagesSchema.default([]),
});

/**
 * PATCH /admin/products/:id body. Scalars and translations are merged; `sports`, `variants`
 * and `images`, when present, REPLACE the whole collection. `translations.en: null` removes
 * the English text (the default language cannot be removed).
 */
export const updateProductBodySchema = z
  .strictObject({
    gender: z.enum(PRODUCT_GENDERS).optional(),
    status: z.enum(PRODUCT_STATUSES).optional(),
    basePrice: wholeNumberSchema.optional(),
    brand: slugSchema.optional(),
    category: slugSchema.optional(),
    translations: z
      .strictObject({
        vi: translationPatchSchema.optional(),
        en: translationPatchSchema.nullable().optional(),
      })
      .refine(hasAnyValue, { message: ADMIN_PRODUCT_MESSAGES.EMPTY_TRANSLATION_UPDATE })
      .optional(),
    sports: sportsSchema.optional(),
    variants: variantsSchema.optional(),
    images: imagesSchema.optional(),
  })
  .refine(hasAnyValue, { message: ADMIN_PRODUCT_MESSAGES.EMPTY_UPDATE });

/* ------------------------------------------------------------------ query/params */

const textFilterSchema = (max: number): z.ZodString => z.string().trim().min(1).max(max);

/** GET /admin/products query string. `q` is exposed as `search` and `lang` as `locale`. */
export const listAdminProductsQuerySchema = z
  .object({
    [ADMIN_PRODUCT_QUERY_PARAMS.LANG]: langSchema,
    [ADMIN_PRODUCT_QUERY_PARAMS.PAGE]: z.coerce
      .number()
      .int()
      .min(PAGINATION.FIRST_PAGE)
      .default(PAGINATION.FIRST_PAGE),
    [ADMIN_PRODUCT_QUERY_PARAMS.LIMIT]: z.coerce
      .number()
      .int()
      .min(PAGINATION.FIRST_PAGE)
      .max(PAGINATION.MAX_LIMIT)
      .default(PAGINATION.DEFAULT_LIMIT),
    [ADMIN_PRODUCT_QUERY_PARAMS.STATUS]: z.enum(PRODUCT_STATUSES).optional(),
    [ADMIN_PRODUCT_QUERY_PARAMS.SEARCH]: textFilterSchema(
      ADMIN_PRODUCT_LIMITS.SEARCH_MAX,
    ).optional(),
    [ADMIN_PRODUCT_QUERY_PARAMS.BRAND]: slugSchema.optional(),
    [ADMIN_PRODUCT_QUERY_PARAMS.CATEGORY]: slugSchema.optional(),
    [ADMIN_PRODUCT_QUERY_PARAMS.SORT]: z
      .enum(ADMIN_PRODUCT_SORTS)
      .default(DEFAULT_ADMIN_PRODUCT_SORT),
  })
  .transform(({ q, lang, ...rest }) => ({
    ...rest,
    locale: lang,
    ...(q === undefined ? {} : { search: q }),
  }));

export const adminProductIdParamsSchema = z.object({
  [ADMIN_PRODUCT_ID_PARAM]: z.uuid(),
});

/* --------------------------------------------------------------- request bundles */

export const listAdminProductsRequestSchemas = { query: listAdminProductsQuerySchema } as const;
export const adminProductRequestSchemas = { params: adminProductIdParamsSchema } as const;
export const createAdminProductRequestSchemas = { body: createProductBodySchema } as const;
export const updateAdminProductRequestSchemas = {
  params: adminProductIdParamsSchema,
  body: updateProductBodySchema,
} as const;

export type ListAdminProductsQuery = z.output<typeof listAdminProductsQuerySchema>;
export type CreateProductInput = z.output<typeof createProductBodySchema>;
export type UpdateProductInput = z.output<typeof updateProductBodySchema>;
export type VariantInput = z.output<typeof variantSchema>;
export type ImageInput = z.output<typeof imageSchema>;
