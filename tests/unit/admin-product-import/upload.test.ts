import express, { type Express } from 'express';
import { MulterError } from 'multer';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { MULTER_ERROR_CODES } from '../../../src/constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import { errorHandlerMiddleware } from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { mapImportUploadErrors } from '../../../src/modules/admin-product-import/admin-product-import.upload.js';
import { buildTestConfig } from '../../helpers/test-app.js';

/** An app whose only route fails with `error`, followed by the mapper and the error handler. */
function appFailingWith(error: Error): Express {
  const app = express();
  app.use(requestIdMiddleware());
  app.post('/', (_req, _res, next) => {
    next(error);
  });
  app.use(mapImportUploadErrors);
  app.use(errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: false }));
  return app;
}

interface ErrorResponse {
  readonly error: { readonly code: string };
}

async function failure(error: Error): Promise<{ status: number; code: string }> {
  const response = await request(appFailingWith(error)).post('/');
  return { status: response.status, code: (response.body as ErrorResponse).error.code };
}

describe('mapImportUploadErrors', () => {
  it('turns a file over the size limit into 413 UPLOAD_TOO_LARGE', async () => {
    expect(await failure(new MulterError(MULTER_ERROR_CODES.FILE_TOO_LARGE))).toEqual({
      status: HTTP_STATUS.PAYLOAD_TOO_LARGE,
      code: ERROR_CODES.UPLOAD_TOO_LARGE,
    });
  });

  it.each([MULTER_ERROR_CODES.UNEXPECTED_FILE, MULTER_ERROR_CODES.FILE_COUNT])(
    'turns %s into 400 UPLOAD_FILE_REQUIRED',
    async (code) => {
      expect(await failure(new MulterError(code))).toEqual({
        status: HTTP_STATUS.BAD_REQUEST,
        code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
      });
    },
  );

  it('turns any other multer error into a 400', async () => {
    expect((await failure(new MulterError('LIMIT_FIELD_COUNT'))).status).toBe(
      HTTP_STATUS.BAD_REQUEST,
    );
  });

  it('passes other errors through unchanged', async () => {
    expect(await failure(new Error('boom'))).toEqual({
      status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
      code: ERROR_CODES.INTERNAL_ERROR,
    });
  });
});
