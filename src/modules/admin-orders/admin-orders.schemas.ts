import { z } from 'zod';
import {
  ADMIN_ORDER_SORTS,
  DEFAULT_ADMIN_ORDER_SORT,
  ORDER_FIELDS,
  ORDER_LIMITS,
  ORDER_MESSAGES,
  ORDER_QUERY_PARAMS,
} from '../../constants/orders.constants.js';
import {
  limitSchema,
  orderCodeParamsSchema,
  orderStatusSchema,
  pageSchema,
} from '../orders/orders.schemas.js';

/**
 * GET /admin/orders query string. `q` is exposed as `search`. `from`/`to` are inclusive bounds
 * on the creation time (ISO date or date-time; a bare date means midnight UTC).
 */
export const listAdminOrdersQuerySchema = z
  .object({
    [ORDER_QUERY_PARAMS.PAGE]: pageSchema,
    [ORDER_QUERY_PARAMS.LIMIT]: limitSchema,
    [ORDER_QUERY_PARAMS.STATUS]: orderStatusSchema.optional(),
    [ORDER_QUERY_PARAMS.SEARCH]: z.string().trim().min(1).max(ORDER_LIMITS.SEARCH_MAX).optional(),
    [ORDER_QUERY_PARAMS.FROM]: z.coerce.date().optional(),
    [ORDER_QUERY_PARAMS.TO]: z.coerce.date().optional(),
    [ORDER_QUERY_PARAMS.SORT]: z.enum(ADMIN_ORDER_SORTS).default(DEFAULT_ADMIN_ORDER_SORT),
  })
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to, {
    message: ORDER_MESSAGES.DATE_RANGE_INVALID,
    path: [ORDER_FIELDS.FROM],
  })
  .transform(({ q, ...rest }) => ({ ...rest, ...(q === undefined ? {} : { search: q }) }));

/** PATCH /admin/orders/:code/status body. */
export const updateOrderStatusBodySchema = z.strictObject({
  [ORDER_FIELDS.STATUS]: orderStatusSchema,
});

export const listAdminOrdersRequestSchemas = { query: listAdminOrdersQuerySchema } as const;
export const adminOrderRequestSchemas = { params: orderCodeParamsSchema } as const;
export const updateOrderStatusRequestSchemas = {
  params: orderCodeParamsSchema,
  body: updateOrderStatusBodySchema,
} as const;

export type ListAdminOrdersQuery = z.output<typeof listAdminOrdersQuerySchema>;
