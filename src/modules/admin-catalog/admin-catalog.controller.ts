import type { RequestHandler, Response } from 'express';
import { ADMIN_CATALOG_RESPONSE_KEYS } from '../../constants/admin-catalog.constants.js';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import type { CatalogCrudService } from './admin-catalog.service.js';

/**
 * How one entity reads its validated request. Each entity supplies concrete, fully typed readers
 * (built with `getValidated`), so the shared controller needs no casts.
 */
export interface CrudBindings<TCreate, TUpdate> {
  /** Key of the entity in `data` (`brand`, `category`, ...). */
  readonly responseKey: string;
  readonly readKey: (res: Response) => string;
  readonly readCreate: (res: Response) => TCreate;
  readonly readUpdate: (res: Response) => { readonly key: string; readonly patch: TUpdate };
}

export interface CatalogCrudController {
  readonly list: RequestHandler;
  readonly get: RequestHandler;
  readonly create: RequestHandler;
  readonly update: RequestHandler;
  readonly remove: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createCatalogCrudController<TView, TCreate, TUpdate>(
  service: CatalogCrudService<TView, TCreate, TUpdate>,
  bindings: CrudBindings<TCreate, TUpdate>,
): CatalogCrudController {
  const list: RequestHandler = async (req, res) => {
    const items = await service.list();
    res
      .status(HTTP_STATUS.OK)
      .json(buildSuccessEnvelope({ [ADMIN_CATALOG_RESPONSE_KEYS.ITEMS]: items }, req.requestId));
  };

  const get: RequestHandler = async (req, res) => {
    const view = await service.get(bindings.readKey(res));
    res
      .status(HTTP_STATUS.OK)
      .json(buildSuccessEnvelope({ [bindings.responseKey]: view }, req.requestId));
  };

  const create: RequestHandler = async (req, res) => {
    const view = await service.create(bindings.readCreate(res));
    res
      .status(HTTP_STATUS.CREATED)
      .json(buildSuccessEnvelope({ [bindings.responseKey]: view }, req.requestId));
  };

  const update: RequestHandler = async (req, res) => {
    const { key, patch } = bindings.readUpdate(res);
    const view = await service.update(key, patch);
    res
      .status(HTTP_STATUS.OK)
      .json(buildSuccessEnvelope({ [bindings.responseKey]: view }, req.requestId));
  };

  /** Hard delete: 204 without a body. */
  const remove: RequestHandler = async (_req, res) => {
    await service.remove(bindings.readKey(res));
    res.status(HTTP_STATUS.NO_CONTENT).end();
  };

  return Object.freeze({ list, get, create, update, remove });
}
