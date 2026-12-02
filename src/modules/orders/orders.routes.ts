import { Router } from 'express';
import { ROUTES } from '../../constants/routes.constants.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import type { TokenService } from '../auth/token.js';
import { createOrdersController } from './orders.controller.js';
import {
  listOrdersRequestSchemas,
  orderRequestSchemas,
  placeOrderRequestSchemas,
} from './orders.schemas.js';
import type { OrdersService } from './orders.service.js';

export interface OrdersRouterDependencies {
  readonly service: OrdersService;
  readonly tokens: Pick<TokenService, 'verify'>;
}

/**
 * Checkout and order history of the signed-in customer. Mounted at `${API_PREFIX}/orders`.
 * Every route requires a valid access token (401 otherwise); there is no guest checkout.
 */
export function createOrdersRouter(deps: OrdersRouterDependencies): Router {
  const controller = createOrdersController(deps.service);
  const router = Router();

  router.use(authenticate(deps.tokens));

  router.post(ROUTES.ORDERS.COLLECTION, validate(placeOrderRequestSchemas), controller.place);
  router.get(ROUTES.ORDERS.COLLECTION, validate(listOrdersRequestSchemas), controller.list);
  router.get(ROUTES.ORDERS.ITEM, validate(orderRequestSchemas), controller.get);

  return router;
}
