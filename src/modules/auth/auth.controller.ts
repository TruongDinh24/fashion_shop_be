import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getAuthUser } from '../../middlewares/authenticate.middleware.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import { loginRequestSchemas, registerRequestSchemas } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export interface AuthController {
  readonly register: RequestHandler;
  readonly login: RequestHandler;
  readonly me: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createAuthController(service: AuthService): AuthController {
  const register: RequestHandler = async (req, res) => {
    const { body } = getValidated(res, registerRequestSchemas);
    const result = await service.register(body);
    res.status(HTTP_STATUS.CREATED).json(buildSuccessEnvelope(result, req.requestId));
  };

  const login: RequestHandler = async (req, res) => {
    const { body } = getValidated(res, loginRequestSchemas);
    const result = await service.login(body);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(result, req.requestId));
  };

  const me: RequestHandler = async (req, res) => {
    const user = await service.getProfile(getAuthUser(res).userId);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ user }, req.requestId));
  };

  return Object.freeze({ register, login, me });
}
