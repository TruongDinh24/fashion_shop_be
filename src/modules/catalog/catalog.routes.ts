import { Router } from 'express';
import { ROUTES } from '../../constants/routes.constants.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createCatalogController } from './catalog.controller.js';
import { catalogFiltersRequestSchemas } from './catalog.schemas.js';
import type { CatalogService } from './catalog.service.js';

export interface CatalogRouterDependencies {
  readonly service: CatalogService;
}

/** Public, read-only catalog metadata. Mounted at `${API_PREFIX}/catalog`. */
export function createCatalogRouter(deps: CatalogRouterDependencies): Router {
  const controller = createCatalogController(deps.service);
  const router = Router();

  router.get(ROUTES.CATALOG.FILTERS, validate(catalogFiltersRequestSchemas), controller.getFilters);

  return router;
}
