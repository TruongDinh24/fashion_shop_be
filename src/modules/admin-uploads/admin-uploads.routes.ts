import { Router } from 'express';
import { CATALOG_ADMIN_ROLE } from '../../constants/admin-products.constants.js';
import { ROUTES } from '../../constants/routes.constants.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { authorizeRole, type RoleLookup } from '../../middlewares/authorize.middleware.js';
import type { TokenService } from '../auth/token.js';
import { createAdminUploadsController } from './admin-uploads.controller.js';
import type { AdminUploadsService } from './admin-uploads.service.js';
import {
  mapBatchUploadErrors,
  mapUploadErrors,
  parseImageBatchUpload,
  parseImageUpload,
} from './admin-uploads.upload.js';

export interface AdminUploadsRouterDependencies {
  readonly service: AdminUploadsService;
  readonly tokens: Pick<TokenService, 'verify'>;
  /** Source of the CURRENT role of the caller. */
  readonly users: RoleLookup;
}

/**
 * Admin-only image upload. Mounted at `${API_PREFIX}/admin/uploads`.
 * The guard runs BEFORE the multipart parser, so an unauthenticated request never has its
 * body read. The returned `url` is what `PATCH /admin/products/:id` takes in `images[].url`.
 */
export function createAdminUploadsRouter(deps: AdminUploadsRouterDependencies): Router {
  const controller = createAdminUploadsController(deps.service);
  const router = Router();

  router.use(authenticate(deps.tokens), authorizeRole(deps.users, CATALOG_ADMIN_ROLE));

  router.post(
    ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES,
    parseImageUpload,
    mapUploadErrors,
    controller.uploadProductImage,
  );
  router.post(
    ROUTES.ADMIN_UPLOADS.PRODUCT_IMAGES_BATCH,
    parseImageBatchUpload,
    mapBatchUploadErrors,
    controller.uploadProductImages,
  );

  return router;
}
