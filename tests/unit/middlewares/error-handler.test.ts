import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../../src/constants/error-messages.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import {
  InternalError,
  NotFoundError,
  ValidationError,
} from '../../../src/lib/errors/http-errors.js';
import { createLogger } from '../../../src/lib/logger.js';
import {
  buildErrorEnvelope,
  errorHandlerMiddleware,
} from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { buildTestConfig } from '../../helpers/test-app.js';

const REQUEST_ID = 'req-123';
const DETAILS = [{ path: 'body.name', message: 'Required' }];

describe('buildErrorEnvelope', () => {
  describe('production', () => {
    it('keeps operational error code, message and details', () => {
      const envelope = buildErrorEnvelope(
        new ValidationError({ details: DETAILS }),
        REQUEST_ID,
        true,
      );

      expect(envelope).toEqual({
        success: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: ERROR_MESSAGES.VALIDATION_FAILED,
          requestId: REQUEST_ID,
          details: DETAILS,
        },
      });
    });

    it('omits details when an operational error has none', () => {
      const envelope = buildErrorEnvelope(new NotFoundError(), REQUEST_ID, true);
      expect(envelope.error).not.toHaveProperty('details');
    });

    it('hides internal message, details and stack for non-operational errors', () => {
      const error = new InternalError({
        cause: new Error('secret db password leak'),
        details: DETAILS,
      });

      const envelope = buildErrorEnvelope(error, REQUEST_ID, true);

      expect(envelope.error).toEqual({
        code: ERROR_CODES.INTERNAL_ERROR,
        message: ERROR_MESSAGES.INTERNAL_ERROR,
        requestId: REQUEST_ID,
      });
      expect(JSON.stringify(envelope)).not.toContain('secret');
    });
  });

  describe('non-production', () => {
    it('exposes the cause message and stack for non-operational errors', () => {
      const cause = new Error('db exploded');
      const envelope = buildErrorEnvelope(new InternalError({ cause }), REQUEST_ID, false);

      expect(envelope.error.message).toBe('db exploded');
      expect(envelope.error.stack).toBe(cause.stack);
    });

    it('keeps the operational message and includes details and stack', () => {
      const error = new ValidationError({ details: DETAILS });
      const envelope = buildErrorEnvelope(error, REQUEST_ID, false);

      expect(envelope.error.message).toBe(ERROR_MESSAGES.VALIDATION_FAILED);
      expect(envelope.error.details).toEqual(DETAILS);
      expect(envelope.error.stack).toBe(error.stack);
    });

    it('omits stack when none is available', () => {
      const error = new NotFoundError();
      Object.defineProperty(error, 'stack', { value: undefined });
      const envelope = buildErrorEnvelope(error, REQUEST_ID, false);
      expect(envelope.error).not.toHaveProperty('stack');
    });
  });
});

function buildApp(
  isProduction: boolean,
  thrown: Error | string,
): {
  app: Express;
  errorSpy: ReturnType<typeof vi.fn>;
  warnSpy: ReturnType<typeof vi.fn>;
} {
  const logger = createLogger(buildTestConfig());
  const errorSpy = vi.fn();
  const warnSpy = vi.fn();
  vi.spyOn(logger, 'error').mockImplementation(errorSpy);
  vi.spyOn(logger, 'warn').mockImplementation(warnSpy);

  const app = express();
  app.use(requestIdMiddleware());
  app.get('/boom', () => {
    // Deliberately allow non-Error throwables to exercise toAppError's fallback.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw thrown;
  });
  app.use(errorHandlerMiddleware({ logger, isProduction }));
  return { app, errorSpy, warnSpy };
}

describe('errorHandlerMiddleware', () => {
  it('renders 4xx envelopes and logs at warn level', async () => {
    const { app, errorSpy, warnSpy } = buildApp(true, new NotFoundError());

    const response = await request(app).get('/boom').set('x-request-id', REQUEST_ID);

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: ERROR_CODES.NOT_FOUND,
        message: ERROR_MESSAGES.NOT_FOUND,
        requestId: REQUEST_ID,
      },
    });
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('renders unknown errors as generic 500 in production and logs at error level', async () => {
    const { app, errorSpy, warnSpy } = buildApp(true, new Error('internal detail'));

    const response = await request(app).get('/boom');

    expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: ERROR_CODES.INTERNAL_ERROR, message: ERROR_MESSAGES.INTERNAL_ERROR },
    });
    expect(response.text).not.toContain('internal detail');
    expect(response.text).not.toContain('stack');
    expect(errorSpy).toHaveBeenCalledOnce();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('includes debug info outside production', async () => {
    const { app } = buildApp(false, new Error('internal detail'));

    const response = await request(app).get('/boom');

    expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
    expect(response.text).toContain('internal detail');
    expect(response.text).toContain('stack');
  });

  it('handles non-Error throwables', async () => {
    const { app } = buildApp(true, 'plain string');

    const response = await request(app).get('/boom');

    expect(response.status).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
  });

  it('delegates to the default handler when headers were already sent', async () => {
    const logger = createLogger(buildTestConfig());
    const errorSpy = vi.fn();
    vi.spyOn(logger, 'error').mockImplementation(errorSpy);
    const app = express();
    app.use(requestIdMiddleware());
    app.get('/partial', (_req, res, next) => {
      res.status(HTTP_STATUS.OK).write('partial');
      next(new Error('late failure'));
    });
    app.use(errorHandlerMiddleware({ logger, isProduction: true }));

    // Express' default handler aborts the connection once headers are sent,
    // so the client may see either a partial response or a socket error.
    await request(app)
      .get('/partial')
      .then(
        () => undefined,
        () => undefined,
      );

    expect(errorSpy).not.toHaveBeenCalled();
  });
});
