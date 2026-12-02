import { Router } from 'express';
import { ORDERS_ADMIN_ROLE } from '../../constants/orders.constants.js';
import { ROUTES } from '../../constants/routes.constants.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorizeRole, type RoleLookup } from '../../middlewares/authorize.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import type { TokenService } from '../auth/token.js';
import { createAdminOrdersController } from './admin-orders.controller.js';
import {
  adminOrderRequestSchemas,
  listAdminOrdersRequestSchemas,
  updateOrderStatusRequestSchemas,
} from './admin-orders.schemas.js';
import type { AdminOrdersService } from './admin-orders.service.js';

export interface AdminOrdersRouterDependencies {
  readonly service: AdminOrdersService;
  readonly tokens: Pick<TokenService, 'verify'>;
  /** Source of the CURRENT role of the caller. */
  readonly users: RoleLookup;
}

/**
 * Admin-only order management. Mounted at `${API_PREFIX}/admin/orders`.
 * Every route first authenticates (401), then checks the caller's current database role (403).
 */
export function createAdminOrdersRouter(deps: AdminOrdersRouterDependencies): Router {
  const controller = createAdminOrdersController(deps.service);
  const router = Router();

  router.use(authenticate(deps.tokens), authorizeRole(deps.users, ORDERS_ADMIN_ROLE));

  router.get(
    ROUTES.ADMIN_ORDERS.COLLECTION,
    validate(listAdminOrdersRequestSchemas),
    controller.list,
  );
  router.get(ROUTES.ADMIN_ORDERS.ITEM, validate(adminOrderRequestSchemas), controller.get);
  router.patch(
    ROUTES.ADMIN_ORDERS.STATUS,
    validate(updateOrderStatusRequestSchemas),
    controller.updateStatus,
  );

  return router;
}
