import { z } from 'zod';
import { ADMIN_CATALOG_MESSAGES } from '../../constants/admin-catalog.constants.js';
import {
  hasAnyValue,
  idParamsSchema,
  isSlugDerivable,
  nameSchema,
  SLUG_DERIVABLE,
  slugSchema,
} from './admin-catalog.schemas.js';

/** POST /admin/brands body. The slug is derived from the name when omitted. */
export const createBrandBodySchema = z
  .strictObject({ name: nameSchema, slug: slugSchema.optional() })
  .refine(isSlugDerivable, SLUG_DERIVABLE);

/** PATCH /admin/brands/:id body. Renaming keeps the slug (public URLs stay stable). */
export const updateBrandBodySchema = z
  .strictObject({ name: nameSchema.optional(), slug: slugSchema.optional() })
  .refine(hasAnyValue, { message: ADMIN_CATALOG_MESSAGES.EMPTY_UPDATE });

export const brandRequestSchemas = { params: idParamsSchema } as const;
export const createBrandRequestSchemas = { body: createBrandBodySchema } as const;
export const updateBrandRequestSchemas = {
  params: idParamsSchema,
  body: updateBrandBodySchema,
} as const;

export type CreateBrandInput = z.output<typeof createBrandBodySchema>;
export type UpdateBrandInput = z.output<typeof updateBrandBodySchema>;
