import type { Router } from 'express';
import { ADMIN_CATALOG_RESPONSE_KEYS } from '../../constants/admin-catalog.constants.js';
import { ROUTES } from '../../constants/routes.constants.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import {
  brandRequestSchemas,
  createBrandRequestSchemas,
  updateBrandRequestSchemas,
} from './admin-brands.schemas.js';
import {
  categoryRequestSchemas,
  createCategoryRequestSchemas,
  updateCategoryRequestSchemas,
} from './admin-categories.schemas.js';
import { createCatalogCrudController } from './admin-catalog.controller.js';
import type {
  AdminBrandsService,
  AdminCategoriesService,
  AdminColorsService,
  AdminSportsService,
} from './admin-catalog.entity-services.js';
import {
  createCatalogCrudRouter,
  type AdminCatalogRouterDependencies,
} from './admin-catalog.routes.js';
import {
  colorRequestSchemas,
  createColorRequestSchemas,
  updateColorRequestSchemas,
} from './admin-colors.schemas.js';
import {
  createSportRequestSchemas,
  sportRequestSchemas,
  updateSportRequestSchemas,
} from './admin-sports.schemas.js';

/** Admin-only brand management. Mounted at `${API_PREFIX}/admin/brands`. */
export function createAdminBrandsRouter(
  deps: AdminCatalogRouterDependencies & { readonly service: AdminBrandsService },
): Router {
  const controller = createCatalogCrudController(deps.service, {
    responseKey: ADMIN_CATALOG_RESPONSE_KEYS.BRAND,
    readKey: (res) => getValidated(res, brandRequestSchemas).params.key,
    readCreate: (res) => getValidated(res, createBrandRequestSchemas).body,
    readUpdate: (res) => {
      const { params, body } = getValidated(res, updateBrandRequestSchemas);
      return { key: params.key, patch: body };
    },
  });
  return createCatalogCrudRouter(
    deps,
    {
      paths: ROUTES.ADMIN_BRANDS,
      schemas: {
        item: brandRequestSchemas,
        create: createBrandRequestSchemas,
        update: updateBrandRequestSchemas,
      },
    },
    controller,
  );
}

/** Admin-only category management. Mounted at `${API_PREFIX}/admin/categories`. */
export function createAdminCategoriesRouter(
  deps: AdminCatalogRouterDependencies & { readonly service: AdminCategoriesService },
): Router {
  const controller = createCatalogCrudController(deps.service, {
    responseKey: ADMIN_CATALOG_RESPONSE_KEYS.CATEGORY,
    readKey: (res) => getValidated(res, categoryRequestSchemas).params.key,
    readCreate: (res) => getValidated(res, createCategoryRequestSchemas).body,
    readUpdate: (res) => {
      const { params, body } = getValidated(res, updateCategoryRequestSchemas);
      return { key: params.key, patch: body };
    },
  });
  return createCatalogCrudRouter(
    deps,
    {
      paths: ROUTES.ADMIN_CATEGORIES,
      schemas: {
        item: categoryRequestSchemas,
        create: createCategoryRequestSchemas,
        update: updateCategoryRequestSchemas,
      },
    },
    controller,
  );
}

/** Admin-only sport management. Mounted at `${API_PREFIX}/admin/sports`. */
export function createAdminSportsRouter(
  deps: AdminCatalogRouterDependencies & { readonly service: AdminSportsService },
): Router {
  const controller = createCatalogCrudController(deps.service, {
    responseKey: ADMIN_CATALOG_RESPONSE_KEYS.SPORT,
    readKey: (res) => getValidated(res, sportRequestSchemas).params.key,
    readCreate: (res) => getValidated(res, createSportRequestSchemas).body,
    readUpdate: (res) => {
      const { params, body } = getValidated(res, updateSportRequestSchemas);
      return { key: params.key, patch: body };
    },
  });
  return createCatalogCrudRouter(
    deps,
    {
      paths: ROUTES.ADMIN_SPORTS,
      schemas: {
        item: sportRequestSchemas,
        create: createSportRequestSchemas,
        update: updateSportRequestSchemas,
      },
    },
    controller,
  );
}

/** Admin-only color management, addressed by code. Mounted at `${API_PREFIX}/admin/colors`. */
export function createAdminColorsRouter(
  deps: AdminCatalogRouterDependencies & { readonly service: AdminColorsService },
): Router {
  const controller = createCatalogCrudController(deps.service, {
    responseKey: ADMIN_CATALOG_RESPONSE_KEYS.COLOR,
    readKey: (res) => getValidated(res, colorRequestSchemas).params.key,
    readCreate: (res) => getValidated(res, createColorRequestSchemas).body,
    readUpdate: (res) => {
      const { params, body } = getValidated(res, updateColorRequestSchemas);
      return { key: params.key, patch: body };
    },
  });
  return createCatalogCrudRouter(
    deps,
    {
      paths: ROUTES.ADMIN_COLORS,
      schemas: {
        item: colorRequestSchemas,
        create: createColorRequestSchemas,
        update: updateColorRequestSchemas,
      },
    },
    controller,
  );
}
