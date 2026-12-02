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

/** POST /admin/sports body. The slug is derived from the name when omitted. */
export const createSportBodySchema = z
  .strictObject({ name: nameSchema, slug: slugSchema.optional() })
  .refine(isSlugDerivable, SLUG_DERIVABLE);

/** PATCH /admin/sports/:id body. Renaming keeps the slug (public URLs stay stable). */
export const updateSportBodySchema = z
  .strictObject({ name: nameSchema.optional(), slug: slugSchema.optional() })
  .refine(hasAnyValue, { message: ADMIN_CATALOG_MESSAGES.EMPTY_UPDATE });

export const sportRequestSchemas = { params: idParamsSchema } as const;
export const createSportRequestSchemas = { body: createSportBodySchema } as const;
export const updateSportRequestSchemas = {
  params: idParamsSchema,
  body: updateSportBodySchema,
} as const;

export type CreateSportInput = z.output<typeof createSportBodySchema>;
export type UpdateSportInput = z.output<typeof updateSportBodySchema>;
