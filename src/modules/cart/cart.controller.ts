import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getAuthUser } from '../../middlewares/authenticate.middleware.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import {
  addItemRequestSchemas,
  mergeRequestSchemas,
  setQuantityRequestSchemas,
  skuRequestSchemas,
} from './cart.schemas.js';
import type { CartService } from './cart.service.js';

export interface CartController {
  readonly get: RequestHandler;
  readonly addItem: RequestHandler;
  readonly setQuantity: RequestHandler;
  readonly removeItem: RequestHandler;
  readonly clear: RequestHandler;
  readonly merge: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createCartController(service: CartService): CartController {
  const get: RequestHandler = async (req, res) => {
    const cart = await service.get(getAuthUser(res).userId);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(cart, req.requestId));
  };

  /** 201 when a line was created, 200 when an existing line grew. */
  const addItem: RequestHandler = async (req, res) => {
    const { body } = getValidated(res, addItemRequestSchemas);
    const { cart, created } = await service.addItem(getAuthUser(res).userId, body);
    res
      .status(created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK)
      .json(buildSuccessEnvelope(cart, req.requestId));
  };

  const setQuantity: RequestHandler = async (req, res) => {
    const { params, body } = getValidated(res, setQuantityRequestSchemas);
    const cart = await service.setQuantity(getAuthUser(res).userId, params.sku, body.quantity);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(cart, req.requestId));
  };

  const removeItem: RequestHandler = async (req, res) => {
    const { params } = getValidated(res, skuRequestSchemas);
    const cart = await service.removeItem(getAuthUser(res).userId, params.sku);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(cart, req.requestId));
  };

  const merge: RequestHandler = async (req, res) => {
    const { body } = getValidated(res, mergeRequestSchemas);
    const result = await service.merge(getAuthUser(res).userId, body.items);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(result, req.requestId));
  };

  const clear: RequestHandler = async (_req, res) => {
    await service.clear(getAuthUser(res).userId);
    res.status(HTTP_STATUS.NO_CONTENT).end();
  };

  return Object.freeze({ get, addItem, setQuantity, removeItem, clear, merge });
}
