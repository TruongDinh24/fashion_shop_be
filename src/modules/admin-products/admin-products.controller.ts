import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import {
  adminProductRequestSchemas,
  createAdminProductRequestSchemas,
  listAdminProductsRequestSchemas,
  updateAdminProductRequestSchemas,
} from './admin-products.schemas.js';
import type { AdminProductsService } from './admin-products.service.js';

export interface AdminProductsController {
  readonly list: RequestHandler;
  readonly get: RequestHandler;
  readonly create: RequestHandler;
  readonly update: RequestHandler;
  readonly archive: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createAdminProductsController(
  service: AdminProductsService,
): AdminProductsController {
  const list: RequestHandler = async (req, res) => {
    const { query } = getValidated(res, listAdminProductsRequestSchemas);
    const result = await service.list(query);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(result, req.requestId));
  };

  const get: RequestHandler = async (req, res) => {
    const { params } = getValidated(res, adminProductRequestSchemas);
    const product = await service.getById(params.id);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ product }, req.requestId));
  };

  const create: RequestHandler = async (req, res) => {
    const { body } = getValidated(res, createAdminProductRequestSchemas);
    const product = await service.create(body);
    res.status(HTTP_STATUS.CREATED).json(buildSuccessEnvelope({ product }, req.requestId));
  };

  const update: RequestHandler = async (req, res) => {
    const { params, body } = getValidated(res, updateAdminProductRequestSchemas);
    const product = await service.update(params.id, body);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ product }, req.requestId));
  };

  /** Soft delete: the product is archived and returned (idempotent). */
  const archive: RequestHandler = async (req, res) => {
    const { params } = getValidated(res, adminProductRequestSchemas);
    const product = await service.archive(params.id);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ product }, req.requestId));
  };

  return Object.freeze({ list, get, create, update, archive });
}
