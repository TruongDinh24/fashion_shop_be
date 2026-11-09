import { Router } from 'express';
import type { AuthConfig } from '../../config/env.js';
import { ROUTES } from '../../constants/routes.constants.js';
import { authRateLimit } from '../../middlewares/auth-rate-limit.middleware.js';
import { authenticate } from '../../middlewares/authenticate.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { createAuthController } from './auth.controller.js';
import { loginRequestSchemas, registerRequestSchemas } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';
import type { TokenService } from './token.js';

export interface AuthRouterDependencies {
  readonly service: AuthService;
  readonly tokens: Pick<TokenService, 'verify'>;
  readonly rateLimit: AuthConfig['rateLimit'];
}

/** Sign-up, login and current-user endpoints. Mounted at `${API_PREFIX}/auth`. */
export function createAuthRouter(deps: AuthRouterDependencies): Router {
  const controller = createAuthController(deps.service);
  // Separate instances keep separate counters: sign-ups must not eat the login budget.
  const registerLimiter = authRateLimit(deps.rateLimit);
  const loginLimiter = authRateLimit(deps.rateLimit);
  const router = Router();

  router.post(
    ROUTES.AUTH.REGISTER,
    registerLimiter,
    validate(registerRequestSchemas),
    controller.register,
  );
  router.post(ROUTES.AUTH.LOGIN, loginLimiter, validate(loginRequestSchemas), controller.login);
  router.get(ROUTES.AUTH.ME, authenticate(deps.tokens), controller.me);

  return router;
}
