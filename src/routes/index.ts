import { Router } from 'express';
import type { Pool } from 'pg';
import type { AppConfig } from '../config/env.js';
import { ROUTES } from '../constants/routes.constants.js';
import { createDatabase } from '../db/client.js';
import type { AppLogger } from '../lib/logger.js';
import { mountAdminCatalog } from '../modules/admin-catalog/admin-catalog.module.js';
import { createAdminUploadsRouter } from '../modules/admin-uploads/admin-uploads.routes.js';
import { createAdminUploadsService } from '../modules/admin-uploads/admin-uploads.service.js';
import { createStorageFromConfig } from '../modules/admin-uploads/storage.factory.js';
import type { StorageService } from '../modules/admin-uploads/storage.types.js';
import { createAdminProductsRepository } from '../modules/admin-products/admin-products.repository.js';
import { createAdminProductsRouter } from '../modules/admin-products/admin-products.routes.js';
import { createAdminProductsService } from '../modules/admin-products/admin-products.service.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createAuthService } from '../modules/auth/auth.service.js';
import { createTokenService } from '../modules/auth/token.js';
import { createUsersRepository } from '../modules/auth/users.repository.js';
import { createCatalogFiltersRepository } from '../modules/catalog/catalog.repository.js';
import { createCatalogRouter } from '../modules/catalog/catalog.routes.js';
import { createCatalogService } from '../modules/catalog/catalog.service.js';
import { createHealthRouter } from '../modules/health/health.routes.js';
import { createProductsRepository } from '../modules/products/products.repository.js';
import { createProductsRouter } from '../modules/products/products.routes.js';
import { createProductsService } from '../modules/products/products.service.js';

export interface ApiRouterDependencies {
  readonly config: AppConfig;
  readonly logger: AppLogger;
  readonly pool: Pool;
  /** Image store; defaults to the one described by `config.storage`. Tests inject a fake. */
  readonly storage?: StorageService;
}

/**
 * Root API router, mounted under API_PREFIX by createApp().
 * Register every module router here.
 */
export function createApiRouter(deps: ApiRouterDependencies): Router {
  const router = Router();

  const tokens = createTokenService({
    secret: deps.config.auth.jwtSecret,
    expiresIn: deps.config.auth.jwtExpiresIn,
  });
  const db = createDatabase(deps.pool);
  const users = createUsersRepository(db);
  const authService = createAuthService({ users, tokens });

  router.use(
    ROUTES.AUTH.BASE,
    createAuthRouter({ service: authService, tokens, rateLimit: deps.config.auth.rateLimit }),
  );

  const productsService = createProductsService({ products: createProductsRepository(db) });

  router.use(ROUTES.PRODUCTS.BASE, createProductsRouter({ service: productsService }));

  const adminProductsService = createAdminProductsService({
    products: createAdminProductsRepository(db),
  });

  router.use(
    ROUTES.ADMIN_PRODUCTS.BASE,
    createAdminProductsRouter({ service: adminProductsService, tokens, users }),
  );

  const adminUploadsService = createAdminUploadsService({
    storage: deps.storage ?? createStorageFromConfig(deps.config.storage),
    logger: deps.logger,
  });

  router.use(
    ROUTES.ADMIN_UPLOADS.BASE,
    createAdminUploadsRouter({ service: adminUploadsService, tokens, users }),
  );

  mountAdminCatalog(router, { db, tokens, users });

  const catalogService = createCatalogService({ filters: createCatalogFiltersRepository(db) });

  router.use(ROUTES.CATALOG.BASE, createCatalogRouter({ service: catalogService }));

  router.use(
    ROUTES.HEALTH.BASE,
    createHealthRouter({
      pool: deps.pool,
      dbTimeoutMs: deps.config.db.healthcheckTimeoutMs,
      logger: deps.logger,
    }),
  );

  return router;
}
