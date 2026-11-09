import type { ErrorRequestHandler } from 'express';
import { ERROR_CODES } from '../constants/error-codes.constants.js';
import { ERROR_MESSAGES, LOG_MESSAGES } from '../constants/error-messages.constants.js';
import { SERVER_ERROR_THRESHOLD } from '../constants/http-status.constants.js';
import type { AppError } from '../lib/errors/app-error.js';
import { toAppError } from '../lib/errors/error-guards.js';
import type { AppLogger } from '../lib/logger.js';
import type { ErrorEnvelope } from '../types/api-response.types.js';

export interface ErrorHandlerDependencies {
  readonly logger: AppLogger;
  readonly isProduction: boolean;
}

function causeOf(error: AppError): Error | undefined {
  return error.cause instanceof Error ? error.cause : undefined;
}

/**
 * Build the public error envelope.
 * Production: non-operational errors are reduced to a generic 500 message
 * with no details; stack traces are never included.
 * Non-production: the underlying cause message and stack are exposed to
 * speed up debugging.
 */
export function buildErrorEnvelope(
  error: AppError,
  requestId: string,
  isProduction: boolean,
): ErrorEnvelope {
  if (isProduction) {
    const exposeDetails = error.isOperational && error.details !== undefined;
    return {
      success: false,
      error: {
        code: error.isOperational ? error.code : ERROR_CODES.INTERNAL_ERROR,
        message: error.isOperational ? error.message : ERROR_MESSAGES.INTERNAL_ERROR,
        requestId,
        ...(exposeDetails ? { details: error.details } : {}),
      },
    };
  }

  const cause = causeOf(error);
  const message = !error.isOperational && cause !== undefined ? cause.message : error.message;
  const stack = (cause ?? error).stack;
  return {
    success: false,
    error: {
      code: error.code,
      message,
      requestId,
      ...(error.details === undefined ? {} : { details: error.details }),
      ...(stack === undefined ? {} : { stack }),
    },
  };
}

/**
 * Terminal error middleware. Normalizes anything thrown via `toAppError`,
 * logs 5xx at error level and 4xx at warn level, and renders an ErrorEnvelope.
 */
export function errorHandlerMiddleware(deps: ErrorHandlerDependencies): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const appError = toAppError(err);
    const logPayload = {
      err: causeOf(appError) ?? appError,
      requestId: req.requestId,
      code: appError.code,
      statusCode: appError.statusCode,
    };
    if (appError.statusCode >= SERVER_ERROR_THRESHOLD) {
      deps.logger.error(logPayload, LOG_MESSAGES.REQUEST_FAILED);
    } else {
      deps.logger.warn(logPayload, LOG_MESSAGES.REQUEST_FAILED);
    }

    res
      .status(appError.statusCode)
      .json(buildErrorEnvelope(appError, req.requestId, deps.isProduction));
  };
}
