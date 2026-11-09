import type { RequestHandler, Response } from 'express';
import { RES_LOCALS_KEYS } from '../constants/app.constants.js';
import {
  AUTHORIZATION_SEPARATOR,
  BEARER_SCHEME,
  type UserRole,
} from '../constants/auth.constants.js';
import { ForbiddenError, UnauthorizedError } from '../lib/errors/http-errors.js';
import type { TokenPayload, TokenService } from '../modules/auth/token.js';

/** Identity of the authenticated caller, stored on `res.locals`. */
export type AuthUser = TokenPayload;

/** Extract the token from `Authorization: Bearer <token>`; undefined if malformed. */
function readBearerToken(header: string | undefined): string | undefined {
  if (header === undefined) {
    return undefined;
  }
  const [scheme, token, ...rest] = header.split(AUTHORIZATION_SEPARATOR);
  const isWellFormed = scheme === BEARER_SCHEME && rest.length === 0;
  return isWellFormed && token !== undefined && token.length > 0 ? token : undefined;
}

/**
 * Require a valid access token. On success the verified identity is available
 * through `getAuthUser(res)`; otherwise the request ends with 401.
 */
export function authenticate(tokens: Pick<TokenService, 'verify'>): RequestHandler {
  return async (req, res, next) => {
    const token = readBearerToken(req.headers.authorization);
    if (token === undefined) {
      next(new UnauthorizedError());
      return;
    }

    // verify() throws UnauthorizedError; Express 5 forwards rejections to next().
    const identity = await tokens.verify(token);
    res.locals[RES_LOCALS_KEYS.AUTH_USER] = Object.freeze({ ...identity });
    next();
  };
}

/** Typed accessor for the identity stored by `authenticate()`. */
export function getAuthUser(res: Response): AuthUser {
  const user = res.locals[RES_LOCALS_KEYS.AUTH_USER] as AuthUser | undefined;
  if (user === undefined) {
    // A route forgot `authenticate()`: fail closed instead of crashing later.
    throw new UnauthorizedError();
  }
  return user;
}

/** Allow only the listed roles. Must run after `authenticate()`. */
export function requireRole(...roles: readonly UserRole[]): RequestHandler {
  return (_req, res, next) => {
    next(roles.includes(getAuthUser(res).role) ? undefined : new ForbiddenError());
  };
}
