import { z } from 'zod';
import {
  idParamsSchema,
  translationsPatchSchema,
  translationsSchema,
} from './admin-catalog.schemas.js';

/** POST /admin/sports body: only translated text (name and slug per language). */
export const createSportBodySchema = z.strictObject({ translations: translationsSchema });

/** PATCH /admin/sports/:id body. */
export const updateSportBodySchema = z.strictObject({ translations: translationsPatchSchema });

export const sportRequestSchemas = { params: idParamsSchema } as const;
export const createSportRequestSchemas = { body: createSportBodySchema } as const;
export const updateSportRequestSchemas = {
  params: idParamsSchema,
  body: updateSportBodySchema,
} as const;

export type CreateSportInput = z.output<typeof createSportBodySchema>;
export type UpdateSportInput = z.output<typeof updateSportBodySchema>;
