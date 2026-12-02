import { z } from 'zod';
import { ADMIN_PRODUCT_LIMITS } from '../../constants/admin-products.constants.js';
import { PAGINATION } from '../../constants/catalog.constants.js';
import {
  NO_SEPARATOR,
  ORDER_CODE_PARAM,
  ORDER_CODE_PATTERN,
  ORDER_DETAIL_CODES,
  ORDER_FIELDS,
  ORDER_LIMITS,
  ORDER_MESSAGES,
  ORDER_QUERY_PARAMS,
  ORDER_STATUSES,
  PHONE_SEPARATORS,
  VN_PHONE_PATTERN,
} from '../../constants/orders.constants.js';

const textSchema = (max: number): z.ZodString => z.string().trim().min(1).max(max);

/** Spaces, dots and dashes are dropped, so `090 123.4567` is stored as `0901234567`. */
const phoneSchema = z
  .string()
  .max(ORDER_LIMITS.PHONE_MAX)
  .transform((phone) => phone.replace(PHONE_SEPARATORS, NO_SEPARATOR))
  .pipe(z.string().regex(VN_PHONE_PATTERN, { message: ORDER_MESSAGES.PHONE_INVALID }));

const lineSchema = z.strictObject({
  [ORDER_FIELDS.SKU]: textSchema(ADMIN_PRODUCT_LIMITS.SKU_MAX),
  [ORDER_FIELDS.QUANTITY]: z
    .number()
    .int()
    .min(ORDER_LIMITS.MIN_QUANTITY)
    .max(ORDER_LIMITS.MAX_QUANTITY),
});

const linesSchema = z
  .array(lineSchema)
  .min(ORDER_LIMITS.MIN_LINES)
  .max(ORDER_LIMITS.MAX_LINES)
  .superRefine((lines, context) => {
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      if (seen.has(line.sku)) {
        context.addIssue({
          code: 'custom',
          message: ORDER_MESSAGES.DUPLICATE_SKU,
          path: [index, ORDER_FIELDS.SKU],
          params: { code: ORDER_DETAIL_CODES.DUPLICATE_ITEM },
        });
      }
      seen.add(line.sku);
    });
  });

const shippingSchema = z.strictObject({
  recipientName: textSchema(ORDER_LIMITS.RECIPIENT_NAME_MAX),
  phone: phoneSchema,
  addressLine: textSchema(ORDER_LIMITS.ADDRESS_LINE_MAX),
  ward: textSchema(ORDER_LIMITS.AREA_NAME_MAX),
  district: textSchema(ORDER_LIMITS.AREA_NAME_MAX),
  province: textSchema(ORDER_LIMITS.AREA_NAME_MAX),
});

/**
 * POST /orders body. Strict: anything the server owns (price, total, status, ...) is a 400.
 * A blank note is stored as no note.
 */
export const placeOrderBodySchema = z
  .strictObject({
    [ORDER_FIELDS.ITEMS]: linesSchema,
    shipping: shippingSchema,
    note: z.string().trim().max(ORDER_LIMITS.NOTE_MAX).optional(),
    clientRequestId: z.uuid().optional(),
  })
  .transform(({ note, clientRequestId, ...rest }) => ({
    ...rest,
    note: note === undefined || note.length === 0 ? null : note,
    clientRequestId: clientRequestId ?? null,
  }));

export const pageSchema = z.coerce
  .number()
  .int()
  .min(PAGINATION.FIRST_PAGE)
  .default(PAGINATION.FIRST_PAGE);

export const limitSchema = z.coerce
  .number()
  .int()
  .min(PAGINATION.FIRST_PAGE)
  .max(PAGINATION.MAX_LIMIT)
  .default(PAGINATION.DEFAULT_LIMIT);

export const orderStatusSchema = z.enum(ORDER_STATUSES);

/** GET /orders query string. */
export const listOrdersQuerySchema = z.object({
  [ORDER_QUERY_PARAMS.PAGE]: pageSchema,
  [ORDER_QUERY_PARAMS.LIMIT]: limitSchema,
  [ORDER_QUERY_PARAMS.STATUS]: orderStatusSchema.optional(),
});

/** `:code`, accepted in any letter case. */
export const orderCodeParamsSchema = z.object({
  [ORDER_CODE_PARAM]: z
    .string()
    .trim()
    .max(ORDER_LIMITS.CODE_MAX)
    .toUpperCase()
    .regex(ORDER_CODE_PATTERN),
});

export const placeOrderRequestSchemas = { body: placeOrderBodySchema } as const;
export const listOrdersRequestSchemas = { query: listOrdersQuerySchema } as const;
export const orderRequestSchemas = { params: orderCodeParamsSchema } as const;

export type PlaceOrderInput = z.output<typeof placeOrderBodySchema>;
export type ListOrdersQuery = z.output<typeof listOrdersQuerySchema>;
