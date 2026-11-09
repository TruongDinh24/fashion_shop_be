import type { RequestHandler } from 'express';
import { RES_LOCALS_KEYS } from '../constants/app.constants.js';
import type { UserRole } from '../constants/auth.constants.js';
import { ERROR_CODES } from '../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../constants/error-messages.constants.js';
import { ForbiddenError, UnauthorizedError } from '../lib/errors/http-errors.js';
import { getAuthUser } from './authenticate.middleware.js';

/** The part of the users repository this middleware needs. */
export interface RoleLookup {
  findById(id: string): Promise<{ readonly role: UserRole } | undefined>;
}

/**
 * Allow only users whose CURRENT database role is one of `roles`. Must run after
 * `authenticate()`.
 *
 * The role inside the JWT is only a snapshot from login time. Reading the row on every
 * request means promoting (`UPDATE users SET role = 'admin'`) or demoting a user takes
 * effect immediately, and a deleted account is rejected even with a still-valid token.
 * The identity stored by `authenticate()` is replaced with the fresh role.
 */
export function authorizeRole(users: RoleLookup, ...roles: readonly UserRole[]): RequestHandler {
  return async (_req, res, next) => {
    const identity = getAuthUser(res);
    const record = await users.findById(identity.userId);
    if (record === undefined) {
      next(
        new UnauthorizedError({
          code: ERROR_CODES.INVALID_TOKEN,
          message: ERROR_MESSAGES.INVALID_TOKEN,
        }),
      );
      return;
    }
    if (!roles.includes(record.role)) {
      next(new ForbiddenError());
      return;
    }
    res.locals[RES_LOCALS_KEYS.AUTH_USER] = Object.freeze({
      userId: identity.userId,
      role: record.role,
    });
    next();
  };
}
