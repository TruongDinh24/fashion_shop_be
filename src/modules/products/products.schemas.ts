import { z } from 'zod';
import {
  CATALOG_LIMITS,
  DEFAULT_PRODUCT_SORT,
  PAGINATION,
  PRODUCT_GENDERS,
  PRODUCT_QUERY_PARAMS,
  PRODUCT_SLUG_PARAM,
  PRODUCT_SORTS,
  SLUG_PATTERN,
} from '../../constants/catalog.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';

const slugSchema = z.string().max(CATALOG_LIMITS.SLUG_MAX).regex(SLUG_PATTERN);

const textFilterSchema = (max: number): z.ZodString => z.string().trim().min(1).max(max);

const priceSchema = z.coerce
  .number()
  .int()
  .min(CATALOG_LIMITS.PRICE_MIN)
  .max(CATALOG_LIMITS.PRICE_MAX);

/**
 * GET /products query string. Numbers arrive as strings and are coerced.
 * The `q` parameter is exposed to the service as `search`. Unknown parameters are ignored.
 */
export const listProductsQuerySchema = z
  .object({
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
  .transform(({ q, ...rest }) => ({
    ...rest,
    ...(q === undefined ? {} : { search: q }),
  }));

export const productSlugParamsSchema = z.object({
  [PRODUCT_SLUG_PARAM]: slugSchema,
});

export const listProductsRequestSchemas = { query: listProductsQuerySchema } as const;
export const getProductRequestSchemas = { params: productSlugParamsSchema } as const;

export type ListProductsQueryInput = z.output<typeof listProductsQuerySchema>;
