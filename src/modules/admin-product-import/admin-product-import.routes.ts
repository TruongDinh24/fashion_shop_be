import { Router } from 'express';
import { CATALOG_ADMIN_ROLE } from '../../constants/admin-products.constants.js';
import { ROUTES } from '../../constants/routes.constants.js';
import type { ProductImportConfig } from '../../config/env.js';
import { authRateLimit } from '../../middlewares/auth-rate-limit.middleware.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorizeRole, type RoleLookup } from '../../middlewares/authorize.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import type { TokenService } from '../auth/token.js';
import {
  createProductImportController,
  importRequestSchemas,
} from './admin-product-import.controller.js';
import type { ProductImportService } from './admin-product-import.service.js';
import { mapImportUploadErrors, parseImportUpload } from './admin-product-import.upload.js';

export interface ProductImportRouterDependencies {
  readonly service: ProductImportService;
  readonly tokens: Pick<TokenService, 'verify'>;
  /** Source of the CURRENT role of the caller. */
  readonly users: RoleLookup;
  readonly rateLimit: ProductImportConfig['rateLimit'];
}

/**
 * Excel bulk import, mounted at `${API_PREFIX}/admin/products` BEFORE the admin products
 * router (so `/import` is never taken for an `:id`). The guard is attached per route, not with
 * `router.use`, so requests meant for the other admin product routes pass through untouched;
 * it runs BEFORE multer, so an unauthenticated request never has its body read.
 */
export function createProductImportRouter(deps: ProductImportRouterDependencies): Router {
  const controller = createProductImportController(deps.service);
  const guard = [authenticate(deps.tokens), authorizeRole(deps.users, CATALOG_ADMIN_ROLE)];
  const router = Router();

  router.get(ROUTES.ADMIN_PRODUCTS.IMPORT_TEMPLATE, ...guard, controller.downloadTemplate);
  router.post(
    ROUTES.ADMIN_PRODUCTS.IMPORT,
    authRateLimit(deps.rateLimit),
    ...guard,
    parseImportUpload,
    mapImportUploadErrors,
    validate(importRequestSchemas),
    controller.importProducts,
  );

  return router;
}
