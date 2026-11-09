import { Router } from 'express';
import { CATALOG_ADMIN_ROLE } from '../../constants/admin-products.constants.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorizeRole, type RoleLookup } from '../../middlewares/authorize.middleware.js';
import { validate, type RequestSchemas } from '../../middlewares/validate.middleware.js';
import type { TokenService } from '../auth/token.js';
import type { CatalogCrudController } from './admin-catalog.controller.js';

export interface AdminCatalogRouterDependencies {
  readonly tokens: Pick<TokenService, 'verify'>;
  /** Source of the CURRENT role of the caller. */
  readonly users: RoleLookup;
}

export interface CrudRouteConfig {
  readonly paths: { readonly COLLECTION: string; readonly ITEM: string };
  readonly schemas: {
    readonly item: RequestSchemas;
    readonly create: RequestSchemas;
    readonly update: RequestSchemas;
  };
}

/** Admin-only guard: authenticate (401), then check the caller's current database role (403). */
export function createAdminRouter(deps: AdminCatalogRouterDependencies): Router {
  const router = Router();
  router.use(authenticate(deps.tokens), authorizeRole(deps.users, CATALOG_ADMIN_ROLE));
  return router;
}

/** list / get / create / update / delete of one attribute entity, admin only. */
export function createCatalogCrudRouter(
  deps: AdminCatalogRouterDependencies,
  config: CrudRouteConfig,
  controller: CatalogCrudController,
): Router {
  const router = createAdminRouter(deps);

  router.get(config.paths.COLLECTION, controller.list);
  router.post(config.paths.COLLECTION, validate(config.schemas.create), controller.create);
  router.get(config.paths.ITEM, validate(config.schemas.item), controller.get);
  router.patch(config.paths.ITEM, validate(config.schemas.update), controller.update);
  router.delete(config.paths.ITEM, validate(config.schemas.item), controller.remove);

  return router;
}
