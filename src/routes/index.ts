import { Router } from 'express';
import type { Pool } from 'pg';
import type { AppConfig } from '../config/env.js';
import { ROUTES } from '../constants/routes.constants.js';
import { createDatabase } from '../db/client.js';
import type { AppLogger } from '../lib/logger.js';
import {
  createAdminCatalogOptions,
  mountAdminCatalog,
} from '../modules/admin-catalog/admin-catalog.module.js';
import { createProductImportRepository } from '../modules/admin-product-import/admin-product-import.repository.js';
import { createProductImportRouter } from '../modules/admin-product-import/admin-product-import.routes.js';
import { createProductImportService } from '../modules/admin-product-import/admin-product-import.service.js';
import { createAdminOrdersRepository } from '../modules/admin-orders/admin-orders.repository.js';
import { createAdminOrdersRouter } from '../modules/admin-orders/admin-orders.routes.js';
import { createAdminOrdersService } from '../modules/admin-orders/admin-orders.service.js';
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
import { createCartRepository } from '../modules/cart/cart.repository.js';
import { createCartRouter } from '../modules/cart/cart.routes.js';
import { createCartService } from '../modules/cart/cart.service.js';
import { createOrdersRepository } from '../modules/orders/orders.repository.js';
import { createOrdersRouter } from '../modules/orders/orders.routes.js';
import { createOrdersService } from '../modules/orders/orders.service.js';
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

  const productImportService = createProductImportService({
    repository: createProductImportRepository(db),
    options: createAdminCatalogOptions(db),
  });

  // Before the admin products router: `/import` must not be read as an `:id`.
  router.use(
    ROUTES.ADMIN_PRODUCTS.BASE,
    createProductImportRouter({
      service: productImportService,
      tokens,
      users,
      rateLimit: deps.config.productImport.rateLimit,
    }),
  );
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

  const ordersService = createOrdersService({ orders: createOrdersRepository({ db }) });

  router.use(ROUTES.ORDERS.BASE, createOrdersRouter({ service: ordersService, tokens }));

  const cartService = createCartService({ cart: createCartRepository({ db }) });
  router.use(ROUTES.CART.BASE, createCartRouter({ service: cartService, tokens }));
  const adminOrdersService = createAdminOrdersService({
    orders: createAdminOrdersRepository(db),
  });

  router.use(
    ROUTES.ADMIN_ORDERS.BASE,
    createAdminOrdersRouter({ service: adminOrdersService, tokens, users }),
  );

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
