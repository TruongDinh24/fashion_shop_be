import { z } from 'zod';
import {
  CATALOG_LIMITS,
  DEFAULT_LOCALE,
  DEFAULT_PRODUCT_SORT,
  LOCALES,
  PAGINATION,
  PRODUCT_GENDERS,
  PRODUCT_QUERY_PARAMS,
  PRODUCT_SLUG_PARAM,
  PRODUCT_SORTS,
  SLUG_PATTERN,
} from '../../constants/catalog.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';

const slugSchema = z.string().max(CATALOG_LIMITS.SLUG_MAX).regex(SLUG_PATTERN);

/** `?lang=vi|en`; absent means the default language. */
export const langSchema = z.enum(LOCALES).default(DEFAULT_LOCALE);

const textFilterSchema = (max: number): z.ZodString => z.string().trim().min(1).max(max);

const priceSchema = z.coerce
  .number()
  .int()
  .min(CATALOG_LIMITS.PRICE_MIN)
  .max(CATALOG_LIMITS.PRICE_MAX);

/**
 * GET /products query string. Numbers arrive as strings and are coerced.
 * The `q` parameter is exposed to the service as `search` and `lang` as `locale`.
 */
export const listProductsQuerySchema = z
  .object({
    [PRODUCT_QUERY_PARAMS.LANG]: langSchema,
    [PRODUCT_QUERY_PARAMS.PAGE]: z.coerce
      .number()
      .int()
      .min(PAGINATION.FIRST_PAGE)
      .default(PAGINATION.FIRST_PAGE),
    [PRODUCT_QUERY_PARAMS.LIMIT]: z.coerce
      .number()
      .int()
      .min(PAGINATION.FIRST_PAGE)
      .max(PAGINATION.MAX_LIMIT)
      .default(PAGINATION.DEFAULT_LIMIT),
    [PRODUCT_QUERY_PARAMS.CATEGORY]: slugSchema.optional(),
    [PRODUCT_QUERY_PARAMS.BRAND]: slugSchema.optional(),
    [PRODUCT_QUERY_PARAMS.SPORT]: slugSchema.optional(),
    [PRODUCT_QUERY_PARAMS.GENDER]: z.enum(PRODUCT_GENDERS).optional(),
    [PRODUCT_QUERY_PARAMS.SIZE]: textFilterSchema(CATALOG_LIMITS.SIZE_MAX).optional(),
    [PRODUCT_QUERY_PARAMS.COLOR]: textFilterSchema(CATALOG_LIMITS.COLOR_MAX).optional(),
    [PRODUCT_QUERY_PARAMS.MIN_PRICE]: priceSchema.optional(),
    [PRODUCT_QUERY_PARAMS.MAX_PRICE]: priceSchema.optional(),
    [PRODUCT_QUERY_PARAMS.SEARCH]: textFilterSchema(CATALOG_LIMITS.SEARCH_MAX).optional(),
    [PRODUCT_QUERY_PARAMS.SORT]: z.enum(PRODUCT_SORTS).default(DEFAULT_PRODUCT_SORT),
  })
  .refine(
    (query) =>
      query.minPrice === undefined ||
      query.maxPrice === undefined ||
      query.minPrice <= query.maxPrice,
    { message: ERROR_MESSAGES.PRICE_RANGE_INVALID, path: [PRODUCT_QUERY_PARAMS.MIN_PRICE] },
  )
  .transform(({ q, lang, ...rest }) => ({
    ...rest,
    locale: lang,
    ...(q === undefined ? {} : { search: q }),
  }));

/** GET /products/:slug query string: only the language is read. */
export const productDetailQuerySchema = z
  .object({ [PRODUCT_QUERY_PARAMS.LANG]: langSchema })
  .transform(({ lang }) => ({ locale: lang }));

export const productSlugParamsSchema = z.object({
  [PRODUCT_SLUG_PARAM]: slugSchema,
});

export const listProductsRequestSchemas = { query: listProductsQuerySchema } as const;
export const getProductRequestSchemas = {
  params: productSlugParamsSchema,
  query: productDetailQuerySchema,
} as const;

export type ListProductsQueryInput = z.output<typeof listProductsQuerySchema>;
