import { Router } from 'express';
import { CATALOG_ADMIN_ROLE } from '../../constants/admin-products.constants.js';
import { ROUTES } from '../../constants/routes.constants.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorizeRole, type RoleLookup } from '../../middlewares/authorize.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createAdminProductsController } from './admin-products.controller.js';
import {
  adminProductRequestSchemas,
  createAdminProductRequestSchemas,
  listAdminProductsRequestSchemas,
  updateAdminProductRequestSchemas,
} from './admin-products.schemas.js';
import type { AdminProductsService } from './admin-products.service.js';
import type { TokenService } from '../auth/token.js';

export interface AdminProductsRouterDependencies {
  readonly service: AdminProductsService;
  readonly tokens: Pick<TokenService, 'verify'>;
  /** Source of the CURRENT role of the caller. */
  readonly users: RoleLookup;
}

/**
 * Admin-only product management. Mounted at `${API_PREFIX}/admin/products`.
 * Every route first authenticates (401), then checks the caller's current database role (403).
 */
export function createAdminProductsRouter(deps: AdminProductsRouterDependencies): Router {
  const controller = createAdminProductsController(deps.service);
  const router = Router();

  router.use(authenticate(deps.tokens), authorizeRole(deps.users, CATALOG_ADMIN_ROLE));

  router.get(
    ROUTES.ADMIN_PRODUCTS.COLLECTION,
    validate(listAdminProductsRequestSchemas),
    controller.list,
  );
  router.post(
    ROUTES.ADMIN_PRODUCTS.COLLECTION,
    validate(createAdminProductRequestSchemas),
    controller.create,
  );
  router.get(ROUTES.ADMIN_PRODUCTS.ITEM, validate(adminProductRequestSchemas), controller.get);
  router.patch(
    ROUTES.ADMIN_PRODUCTS.ITEM,
    validate(updateAdminProductRequestSchemas),
    controller.update,
  );
  router.delete(
    ROUTES.ADMIN_PRODUCTS.ITEM,
    validate(adminProductRequestSchemas),
    controller.archive,
  );

  return router;
}
