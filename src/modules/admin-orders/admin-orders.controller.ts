import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import {
  adminOrderRequestSchemas,
  listAdminOrdersRequestSchemas,
  updateOrderStatusRequestSchemas,
} from './admin-orders.schemas.js';
import type { AdminOrdersService } from './admin-orders.service.js';

export interface AdminOrdersController {
  readonly list: RequestHandler;
  readonly get: RequestHandler;
  readonly updateStatus: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createAdminOrdersController(service: AdminOrdersService): AdminOrdersController {
  const list: RequestHandler = async (req, res) => {
    const { query } = getValidated(res, listAdminOrdersRequestSchemas);
    const result = await service.list(query);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(result, req.requestId));
  };

  const get: RequestHandler = async (req, res) => {
    const { params } = getValidated(res, adminOrderRequestSchemas);
    const order = await service.getByCode(params.code);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ order }, req.requestId));
  };

  const updateStatus: RequestHandler = async (req, res) => {
    const { params, body } = getValidated(res, updateOrderStatusRequestSchemas);
    const order = await service.changeStatus(params.code, body.status);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ order }, req.requestId));
  };

  return Object.freeze({ list, get, updateStatus });
}
