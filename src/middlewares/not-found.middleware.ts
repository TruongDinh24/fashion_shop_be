import type { RequestHandler } from 'express';
import { ERROR_MESSAGES } from '../constants/error-messages.constants.js';
import { NotFoundError } from '../lib/errors/http-errors.js';

/** Catch-all for unmatched routes. Must be mounted after every router. */
export function notFoundMiddleware(): RequestHandler {
  return () => {
    throw new NotFoundError({ message: ERROR_MESSAGES.ROUTE_NOT_FOUND });
  };
}
