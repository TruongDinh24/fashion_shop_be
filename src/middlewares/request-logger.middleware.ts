import type { Request, RequestHandler, Response } from 'express';
import type { LevelWithSilent } from 'pino';
import { pinoHttp, type StdSerializedResults } from 'pino-http';

type SerializedResponse = StdSerializedResults['res'];
import { HTTP_LOG_LEVELS } from '../constants/app.constants.js';
import { SERVER_ERROR_THRESHOLD, HTTP_STATUS } from '../constants/http-status.constants.js';
import type { AppLogger } from '../lib/logger.js';

/** Map a finished response to a log level. */
export function resolveLogLevel(statusCode: number, error?: Error): LevelWithSilent {
  if (error !== undefined || statusCode >= SERVER_ERROR_THRESHOLD) {
    return HTTP_LOG_LEVELS.SERVER_ERROR;
  }
  if (statusCode >= HTTP_STATUS.BAD_REQUEST) {
    return HTTP_LOG_LEVELS.CLIENT_ERROR;
  }
  return HTTP_LOG_LEVELS.SUCCESS;
}

/**
 * HTTP access logging via pino-http, bound to the request id assigned by
 * request-id.middleware (must run after it). Exposes `req.log` as a child
 * logger that carries `reqId` on every line.
 */
export function requestLoggerMiddleware(logger: AppLogger): RequestHandler {
  const httpLogger = pinoHttp<Request, Response>({
    logger,
    genReqId: (req) => req.requestId,
    customLogLevel: (_req, res, error) => resolveLogLevel(res.statusCode, error),
    // Request headers are kept (sensitive ones are redacted by the base
    // logger); response headers are dropped to keep access logs compact.
    serializers: {
      res: (res: SerializedResponse) => ({ statusCode: res.statusCode }),
    },
  });

  return (req, res, next) => {
    httpLogger(req, res);
    next();
  };
}
