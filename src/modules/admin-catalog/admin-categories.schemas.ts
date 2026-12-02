import { z } from 'zod';
import { ADMIN_CATALOG_MESSAGES } from '../../constants/admin-catalog.constants.js';
import {
  hasAnyValue,
  idParamsSchema,
  isSlugDerivable,
  nameSchema,
  SLUG_DERIVABLE,
  slugSchema,
  sortOrderSchema,
} from './admin-catalog.schemas.js';

/**
 * POST /admin/categories body. `parentId` is the id of a top-level category (two levels only).
 * The slug is derived from the name when omitted.
 */
export const createCategoryBodySchema = z
  .strictObject({
    parentId: z.uuid().nullable().optional(),
    sortOrder: sortOrderSchema.default(0),
    name: nameSchema,
    slug: slugSchema.optional(),
  })
  .refine(isSlugDerivable, SLUG_DERIVABLE);

/**
 * PATCH /admin/categories/:id body. `parentId: null` moves a category to the top level. Renaming
 * keeps the slug (public URLs stay stable).
 */
export const updateCategoryBodySchema = z
  .strictObject({
    parentId: z.uuid().nullable().optional(),
    sortOrder: sortOrderSchema.optional(),
    name: nameSchema.optional(),
    slug: slugSchema.optional(),
  })
  .refine(hasAnyValue, { message: ADMIN_CATALOG_MESSAGES.EMPTY_UPDATE });

export const categoryRequestSchemas = { params: idParamsSchema } as const;
export const createCategoryRequestSchemas = { body: createCategoryBodySchema } as const;
export const updateCategoryRequestSchemas = {
  params: idParamsSchema,
  body: updateCategoryBodySchema,
} as const;

export type CreateCategoryInput = z.output<typeof createCategoryBodySchema>;
export type UpdateCategoryInput = z.output<typeof updateCategoryBodySchema>;
