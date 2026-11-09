import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import { catalogFiltersRequestSchemas } from './catalog.schemas.js';
import type { CatalogService } from './catalog.service.js';

export interface CatalogController {
  readonly getFilters: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createCatalogController(service: CatalogService): CatalogController {
  const getFilters: RequestHandler = async (req, res) => {
    const { query } = getValidated(res, catalogFiltersRequestSchemas);
    const filters = await service.getFilters(query.locale);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(filters, req.requestId));
  };

  return Object.freeze({ getFilters });
}
