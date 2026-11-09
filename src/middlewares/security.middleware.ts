import compression from 'compression';
import cors, { type CorsOptions } from 'cors';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { SecurityConfig } from '../config/env.js';
import { CORS_WILDCARD, RATE_LIMIT_HEADERS_DRAFT } from '../constants/app.constants.js';
import { TooManyRequestsError } from '../lib/errors/http-errors.js';

/**
 * Translate the configured origin list into a cors `origin` option:
 *   []           -> false (CORS disabled, no ACAO header)
 *   ['*']        -> true  (reflect any origin)
 *   [a, b, ...]  -> exact allow-list
 */
export function resolveCorsOrigin(origins: readonly string[]): CorsOptions['origin'] {
  if (origins.includes(CORS_WILDCARD)) {
    return true;
  }
  if (origins.length === 0) {
    return false;
  }
  return [...origins];
}

/**
 * Compose security-related middleware in a single router:
 * helmet -> cors -> rate limit -> compression.
 */
export function securityMiddleware(config: SecurityConfig): Router {
  const router = Router();
  const allowList = resolveCorsOrigin(config.corsOrigins);

  router.use(helmet());
  router.use(
    cors({
      origin: allowList,
      credentials: Array.isArray(allowList),
    }),
  );
  router.use(
    rateLimit({
      windowMs: config.rateLimit.windowMs,
      limit: config.rateLimit.max,
      standardHeaders: RATE_LIMIT_HEADERS_DRAFT,
      legacyHeaders: false,
      handler: (_req, _res, next) => {
        next(new TooManyRequestsError());
      },
    }),
  );
  router.use(compression());

  return router;
}
