import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import { getProductRequestSchemas, listProductsRequestSchemas } from './products.schemas.js';
import type { ProductsService } from './products.service.js';

export interface ProductsController {
  readonly list: RequestHandler;
  readonly getBySlug: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createProductsController(service: ProductsService): ProductsController {
  const list: RequestHandler = async (req, res) => {
    const { query } = getValidated(res, listProductsRequestSchemas);
    const result = await service.list(query);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(result, req.requestId));
  };

  const getBySlug: RequestHandler = async (req, res) => {
    const { params, query } = getValidated(res, getProductRequestSchemas);
    const product = await service.getBySlug(params.slug, query.locale);
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope({ product }, req.requestId));
  };

  return Object.freeze({ list, getBySlug });
}
