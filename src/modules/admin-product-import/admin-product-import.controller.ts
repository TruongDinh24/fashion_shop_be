import type { RequestHandler } from 'express';
import { z } from 'zod';
import {
  DRY_RUN_PARAM,
  DRY_RUN_VALUES,
  TEMPLATE_FILE_NAME,
  XLSX_MIME_TYPE,
} from '../../constants/admin-product-import.constants.js';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import { getValidated } from '../../middlewares/validate.middleware.js';
import type { ProductImportService } from './admin-product-import.service.js';

/** `?dryRun=true|false` (default false); other query parameters are ignored. */
export const importRequestSchemas = {
  query: z.object({
    [DRY_RUN_PARAM]: z
      .enum([DRY_RUN_VALUES.TRUE, DRY_RUN_VALUES.FALSE])
      .default(DRY_RUN_VALUES.FALSE)
      .transform((value) => value === DRY_RUN_VALUES.TRUE),
  }),
} as const;

export interface ProductImportController {
  readonly importProducts: RequestHandler;
  readonly downloadTemplate: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createProductImportController(
  service: ProductImportService,
): ProductImportController {
  const importProducts: RequestHandler = async (req, res) => {
    const { query } = getValidated(res, importRequestSchemas);
    const result = await service.importWorkbook(req.file, { dryRun: query.dryRun });
    res
      .status(result.dryRun ? HTTP_STATUS.OK : HTTP_STATUS.CREATED)
      .json(buildSuccessEnvelope(result, req.requestId));
  };

  const downloadTemplate: RequestHandler = async (_req, res) => {
    const workbook = await service.buildTemplate();
    res.status(HTTP_STATUS.OK).attachment(TEMPLATE_FILE_NAME).type(XLSX_MIME_TYPE).send(workbook);
  };

  return Object.freeze({ importProducts, downloadTemplate });
}
