import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getAuthUser } from '../../middlewares/authenticate.middleware.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import {
  listOrdersRequestSchemas,
  orderRequestSchemas,
  placeOrderRequestSchemas,
} from './orders.schemas.js';
import type { OrdersService } from './orders.service.js';

export interface OrdersController {
  readonly place: RequestHandler;
  readonly list: RequestHandler;
  readonly get: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createOrdersController(service: OrdersService): OrdersController {
  /** 201 for a new order, 200 when a clientRequestId replay returns the earlier one. */
  const place: RequestHandler = async (req, res) => {
    const { body } = getValidated(res, placeOrderRequestSchemas);
    const { userId } = getAuthUser(res);
    const { order, created } = await service.place(userId, body);
    res
      .status(created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK)
      .json(buildSuccessEnvelope({ order }, req.requestId));
  };

  const list: RequestHandler = async (req, res) => {
    const { query } = getValidated(res, listOrdersRequestSchemas);
    const result = await service.listMine(getAuthUser(res).userId, query);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(result, req.requestId));
  };

  const get: RequestHandler = async (req, res) => {
    const { params } = getValidated(res, orderRequestSchemas);
    const order = await service.getMine(getAuthUser(res).userId, params.code);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ order }, req.requestId));
  };

  return Object.freeze({ place, list, get });
}
