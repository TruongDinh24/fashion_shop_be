import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthConfig } from '../config/env.js';
import { RATE_LIMIT_HEADERS_DRAFT } from '../constants/app.constants.js';
import { TooManyRequestsError } from '../lib/errors/http-errors.js';

/**
 * Stricter limiter for credential endpoints (register/login), on top of the
 * global one, to slow down password guessing and mass sign-ups.
 */
export function authRateLimit(config: AuthConfig['rateLimit']): RequestHandler {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.max,
    standardHeaders: RATE_LIMIT_HEADERS_DRAFT,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new TooManyRequestsError());
    },
  });
}
