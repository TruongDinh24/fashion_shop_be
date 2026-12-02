import { z } from 'zod';
import {
  ADMIN_CATALOG_LIMITS,
  ADMIN_CATALOG_MESSAGES,
  ADMIN_CATALOG_PARAMS,
  HEX_COLOR_PATTERN,
} from '../../constants/admin-catalog.constants.js';
import { CATALOG_LIMITS, SLUG_PATTERN } from '../../constants/catalog.constants.js';
import { hasAnyValue } from './admin-catalog.schemas.js';

/** Lower-case words separated by single dashes (`black`, `navy-blue`). Immutable once created. */
const codeSchema = z.string().min(1).max(CATALOG_LIMITS.COLOR_MAX).regex(SLUG_PATTERN);

/** `#RRGGBB`, stored upper-case. */
const hexSchema = z
  .string()
  .regex(HEX_COLOR_PATTERN)
  .transform((hex) => hex.toUpperCase());

const labelSchema = z.string().trim().min(1).max(ADMIN_CATALOG_LIMITS.COLOR_LABEL_MAX);

/** POST /admin/colors body. */
export const createColorBodySchema = z.strictObject({
  code: codeSchema,
  hex: hexSchema.nullable().optional(),
  label: labelSchema,
});

/**
 * PATCH /admin/colors/:code body. `code` is accepted only so the service can refuse a change with
 * a clear 422 (repeating the current code is harmless).
 */
export const updateColorBodySchema = z
  .strictObject({
    code: codeSchema.optional(),
    hex: hexSchema.nullable().optional(),
    label: labelSchema.optional(),
  })
  .refine(hasAnyValue, { message: ADMIN_CATALOG_MESSAGES.EMPTY_UPDATE });

/** `/:code`, exposed to the controller as `key`. */
const codeParamsSchema = z
  .object({ [ADMIN_CATALOG_PARAMS.CODE]: codeSchema })
  .transform((params) => ({ key: params[ADMIN_CATALOG_PARAMS.CODE] }));

export const colorRequestSchemas = { params: codeParamsSchema } as const;
export const createColorRequestSchemas = { body: createColorBodySchema } as const;
export const updateColorRequestSchemas = {
  params: codeParamsSchema,
  body: updateColorBodySchema,
} as const;

export type CreateColorInput = z.output<typeof createColorBodySchema>;
export type UpdateColorInput = z.output<typeof updateColorBodySchema>;
