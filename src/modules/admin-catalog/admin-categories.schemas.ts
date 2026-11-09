import { z } from 'zod';
import { ADMIN_CATALOG_MESSAGES } from '../../constants/admin-catalog.constants.js';
import {
  hasAnyValue,
  idParamsSchema,
  sortOrderSchema,
  translationsPatchSchema,
  translationsSchema,
} from './admin-catalog.schemas.js';

/** POST /admin/categories body. `parentId` is the id of a top-level category (two levels only). */
export const createCategoryBodySchema = z.strictObject({
  parentId: z.uuid().nullable().optional(),
  sortOrder: sortOrderSchema.default(0),
  translations: translationsSchema,
});

/** PATCH /admin/categories/:id body. `parentId: null` moves a category to the top level. */
export const updateCategoryBodySchema = z
  .strictObject({
    parentId: z.uuid().nullable().optional(),
    sortOrder: sortOrderSchema.optional(),
    translations: translationsPatchSchema.optional(),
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
