import { z } from 'zod';
import { ADMIN_PRODUCT_LIMITS } from '../../constants/admin-products.constants.js';
import {
  CART_DETAIL_CODES,
  CART_FIELDS,
  CART_LIMITS,
  CART_MESSAGES,
} from '../../constants/cart.constants.js';

const skuSchema = z.string().trim().min(1).max(ADMIN_PRODUCT_LIMITS.SKU_MAX);

const quantitySchema = z.number().int().min(CART_LIMITS.MIN_QUANTITY).max(CART_LIMITS.MAX_QUANTITY);

/** POST /cart/items body. Strict: anything the server owns (price, total, ...) is a 400. */
export const addItemBodySchema = z.strictObject({
  [CART_FIELDS.SKU]: skuSchema,
  [CART_FIELDS.QUANTITY]: quantitySchema,
});

/** PATCH /cart/items/:sku body. */
export const setQuantityBodySchema = z.strictObject({
  [CART_FIELDS.QUANTITY]: quantitySchema,
});

/** `:sku`, trimmed. */
export const skuParamsSchema = z.object({
  [CART_FIELDS.SKU]: skuSchema,
});

const mergeLinesSchema = z
  .array(addItemBodySchema)
  .min(CART_LIMITS.MIN_LINES)
  .max(CART_LIMITS.MAX_LINES)
  .superRefine((lines, context) => {
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      if (seen.has(line.sku)) {
        context.addIssue({
          code: 'custom',
          message: CART_MESSAGES.DUPLICATE_SKU,
          path: [index, CART_FIELDS.SKU],
          params: { code: CART_DETAIL_CODES.DUPLICATE_ITEM },
        });
      }
      seen.add(line.sku);
    });
  });

/** POST /cart/merge body: the guest cart, one line per sku. */
export const mergeBodySchema = z.strictObject({
  [CART_FIELDS.ITEMS]: mergeLinesSchema,
});

export const addItemRequestSchemas = { body: addItemBodySchema } as const;
export const mergeRequestSchemas = { body: mergeBodySchema } as const;
export const setQuantityRequestSchemas = {
  params: skuParamsSchema,
  body: setQuantityBodySchema,
} as const;
export const skuRequestSchemas = { params: skuParamsSchema } as const;

export type AddItemInput = z.output<typeof addItemBodySchema>;
