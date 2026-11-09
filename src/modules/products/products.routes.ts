import { Router } from 'express';
import { ROUTES } from '../../constants/routes.constants.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createProductsController } from './products.controller.js';
import { getProductRequestSchemas, listProductsRequestSchemas } from './products.schemas.js';
import type { ProductsService } from './products.service.js';

export interface ProductsRouterDependencies {
  readonly service: ProductsService;
}

/** Public, read-only product catalog. Mounted at `${API_PREFIX}/products`. */
export function createProductsRouter(deps: ProductsRouterDependencies): Router {
  const controller = createProductsController(deps.service);
  const router = Router();

  router.get(ROUTES.PRODUCTS.LIST, validate(listProductsRequestSchemas), controller.list);
  router.get(ROUTES.PRODUCTS.DETAIL, validate(getProductRequestSchemas), controller.getBySlug);

  return router;
}
