import type { RequestHandler, Router } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { ROUTES } from '../../constants/routes.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import type { AdminCatalogOptionsService } from './admin-catalog-options.service.js';
import { createAdminRouter, type AdminCatalogRouterDependencies } from './admin-catalog.routes.js';

/**
 * Admin-only option lists for the product form (brands, categories, sports, colors, sizes, ...),
 * whatever the status of the products that use them. Mounted at `${API_PREFIX}/admin/catalog`.
 */
export function createAdminCatalogOptionsRouter(
  deps: AdminCatalogRouterDependencies & { readonly service: AdminCatalogOptionsService },
): Router {
  const router = createAdminRouter(deps);

  const getOptions: RequestHandler = async (req, res) => {
    const options = await deps.service.getOptions();
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(options, req.requestId));
  };

  router.get(ROUTES.ADMIN_CATALOG.OPTIONS, getOptions);

  return router;
}
