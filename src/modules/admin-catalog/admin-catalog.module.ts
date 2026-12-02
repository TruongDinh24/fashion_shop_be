import type { Router } from 'express';
import { ROUTES } from '../../constants/routes.constants.js';
import type { Database } from '../../db/client.js';
import { createAdminBrandsRepository } from './admin-brands.repository.js';
import { createAdminCategoriesRepository } from './admin-categories.repository.js';
import { createSizesRepository } from './admin-catalog-options.repository.js';
import { createAdminCatalogOptionsRouter } from './admin-catalog-options.routes.js';
import {
  createAdminCatalogOptionsService,
  type AdminCatalogOptionsService,
} from './admin-catalog-options.service.js';
import {
  createAdminBrandsService,
  createAdminCategoriesService,
  createAdminColorsService,
  createAdminSportsService,
} from './admin-catalog.entity-services.js';
import {
  createAdminBrandsRouter,
  createAdminCategoriesRouter,
  createAdminColorsRouter,
  createAdminSportsRouter,
} from './admin-catalog.entity-routes.js';
import type { AdminCatalogRouterDependencies } from './admin-catalog.routes.js';
import { createAdminColorsRepository } from './admin-colors.repository.js';
import { createAdminSportsRepository } from './admin-sports.repository.js';

export interface AdminCatalogModuleDependencies extends AdminCatalogRouterDependencies {
  readonly db: Database;
}

/** The product-form option lists (also used by the product import template). */
export function createAdminCatalogOptions(db: Database): AdminCatalogOptionsService {
  return createAdminCatalogOptionsService({
    brands: createAdminBrandsRepository(db),
    categories: createAdminCategoriesRepository(db),
    sports: createAdminSportsRepository(db),
    colors: createAdminColorsRepository(db),
    sizes: createSizesRepository(db),
  });
}

/**
 * Wire and mount the admin attribute APIs (brands, categories, sports, colors and the option
 * lists) on `router`. Products have their own module (`admin-products`).
 */
export function mountAdminCatalog(router: Router, deps: AdminCatalogModuleDependencies): void {
  const { db, tokens, users } = deps;
  const guard: AdminCatalogRouterDependencies = { tokens, users };

  const brands = createAdminBrandsRepository(db);
  const categories = createAdminCategoriesRepository(db);
  const sports = createAdminSportsRepository(db);
  const colors = createAdminColorsRepository(db);

  router.use(
    ROUTES.ADMIN_BRANDS.BASE,
    createAdminBrandsRouter({ ...guard, service: createAdminBrandsService({ brands }) }),
  );
  router.use(
    ROUTES.ADMIN_CATEGORIES.BASE,
    createAdminCategoriesRouter({
      ...guard,
      service: createAdminCategoriesService({ categories }),
    }),
  );
  router.use(
    ROUTES.ADMIN_SPORTS.BASE,
    createAdminSportsRouter({ ...guard, service: createAdminSportsService({ sports }) }),
  );
  router.use(
    ROUTES.ADMIN_COLORS.BASE,
    createAdminColorsRouter({ ...guard, service: createAdminColorsService({ colors }) }),
  );
  router.use(
    ROUTES.ADMIN_CATALOG.BASE,
    createAdminCatalogOptionsRouter({ ...guard, service: createAdminCatalogOptions(db) }),
  );
}
