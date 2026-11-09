import { z } from 'zod';
import { PRODUCT_QUERY_PARAMS } from '../../constants/catalog.constants.js';
import { langSchema } from '../products/products.schemas.js';

/** GET /catalog/filters query string: only `?lang=` is read; it is exposed as `locale`. */
export const catalogFiltersQuerySchema = z
  .object({ [PRODUCT_QUERY_PARAMS.LANG]: langSchema })
  .transform(({ lang }) => ({ locale: lang }));

export const catalogFiltersRequestSchemas = { query: catalogFiltersQuerySchema } as const;
