import express, { type Express } from 'express';
import type { Pool } from 'pg';
import type { AppConfig } from './config/env.js';
import { EXPRESS_SETTINGS, JSON_BODY_LIMIT } from './constants/app.constants.js';
import { API_PREFIX } from './constants/routes.constants.js';
import type { AppLogger } from './lib/logger.js';
import { errorHandlerMiddleware } from './middlewares/error-handler.middleware.js';
import { notFoundMiddleware } from './middlewares/not-found.middleware.js';
import { requestIdMiddleware } from './middlewares/request-id.middleware.js';
import { requestLoggerMiddleware } from './middlewares/request-logger.middleware.js';
import { securityMiddleware } from './middlewares/security.middleware.js';
import type { StorageService } from './modules/admin-uploads/storage.types.js';
import { createApiRouter } from './routes/index.js';

export interface AppDependencies {
  readonly config: AppConfig;
  readonly logger: AppLogger;
  readonly pool: Pool;
  /** Optional image store override (tests); see ApiRouterDependencies. */
  readonly storage?: StorageService;
}

/**
 * Build the Express application. Does not listen on a port, so it can be
 * driven directly by supertest.
 *
 * Middleware order:
 *   request-id -> request-logger -> security -> json body -> API routes
 *   -> not-found -> error-handler
 */
export function createApp(deps: AppDependencies): Express {
  const { config, logger, pool, storage } = deps;
  const app = express();

  app.disable(EXPRESS_SETTINGS.X_POWERED_BY);
  app.set(EXPRESS_SETTINGS.TRUST_PROXY, config.server.trustProxy);

  app.use(requestIdMiddleware());
  app.use(requestLoggerMiddleware(logger));
  app.use(securityMiddleware(config.security));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use(
    API_PREFIX,
    createApiRouter({ config, logger, pool, ...(storage === undefined ? {} : { storage }) }),
  );

  app.use(notFoundMiddleware());
  app.use(errorHandlerMiddleware({ logger, isProduction: config.isProduction }));

  return app;
}
