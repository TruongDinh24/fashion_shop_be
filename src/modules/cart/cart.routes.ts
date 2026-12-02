import { Router } from 'express';
import { ROUTES } from '../../constants/routes.constants.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import type { TokenService } from '../auth/token.js';
import { createCartController } from './cart.controller.js';
import {
  addItemRequestSchemas,
  mergeRequestSchemas,
  setQuantityRequestSchemas,
  skuRequestSchemas,
} from './cart.schemas.js';
import type { CartService } from './cart.service.js';

export interface CartRouterDependencies {
  readonly service: CartService;
  readonly tokens: Pick<TokenService, 'verify'>;
}

/**
 * The signed-in customer's server-side cart. Mounted at `${API_PREFIX}/cart`. Every route
 * requires a valid access token (401 otherwise): the cart belongs to an account.
 */
export function createCartRouter(deps: CartRouterDependencies): Router {
  const controller = createCartController(deps.service);
  const router = Router();

  router.use(authenticate(deps.tokens));

  router.get(ROUTES.CART.COLLECTION, controller.get);
  router.delete(ROUTES.CART.COLLECTION, controller.clear);
  router.post(ROUTES.CART.ITEMS, validate(addItemRequestSchemas), controller.addItem);
  router.post(ROUTES.CART.MERGE, validate(mergeRequestSchemas), controller.merge);
  router.patch(ROUTES.CART.ITEM, validate(setQuantityRequestSchemas), controller.setQuantity);
  router.delete(ROUTES.CART.ITEM, validate(skuRequestSchemas), controller.removeItem);

  return router;
}
