import { ERROR_CODES, type ErrorCode } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import { AppError } from './app-error.js';

/** Optional overrides accepted by every concrete HTTP error. */
export interface HttpErrorOptions {
  readonly message?: string;
  readonly code?: ErrorCode;
  readonly details?: readonly ErrorDetail[];
  readonly cause?: Error;
}

function withOptional(options: HttpErrorOptions): Pick<HttpErrorOptions, 'details' | 'cause'> {
  return {
    ...(options.details === undefined ? {} : { details: options.details }),
    ...(options.cause === undefined ? {} : { cause: options.cause }),
  };
}

export class BadRequestError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      code: options.code ?? ERROR_CODES.BAD_REQUEST,
      message: options.message ?? ERROR_MESSAGES.BAD_REQUEST,
      ...withOptional(options),
    });
  }
}

export class ValidationError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      code: options.code ?? ERROR_CODES.VALIDATION_ERROR,
      message: options.message ?? ERROR_MESSAGES.VALIDATION_FAILED,
      ...withOptional(options),
    });
  }
}

export class PayloadTooLargeError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.PAYLOAD_TOO_LARGE,
      code: options.code ?? ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: options.message ?? ERROR_MESSAGES.PAYLOAD_TOO_LARGE,
      ...withOptional(options),
    });
  }
}

export class UnsupportedMediaTypeError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      code: options.code ?? ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
      message: options.message ?? ERROR_MESSAGES.UNSUPPORTED_MEDIA_TYPE,
      ...withOptional(options),
    });
  }
}

export class UnauthorizedError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.UNAUTHORIZED,
      code: options.code ?? ERROR_CODES.UNAUTHORIZED,
      message: options.message ?? ERROR_MESSAGES.UNAUTHORIZED,
      ...withOptional(options),
    });
  }
}

export class ForbiddenError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.FORBIDDEN,
      code: options.code ?? ERROR_CODES.FORBIDDEN,
      message: options.message ?? ERROR_MESSAGES.FORBIDDEN,
      ...withOptional(options),
    });
  }
}

export class NotFoundError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.NOT_FOUND,
      code: options.code ?? ERROR_CODES.NOT_FOUND,
      message: options.message ?? ERROR_MESSAGES.NOT_FOUND,
      ...withOptional(options),
    });
  }
}

export class ConflictError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.CONFLICT,
      code: options.code ?? ERROR_CODES.CONFLICT,
      message: options.message ?? ERROR_MESSAGES.CONFLICT,
      ...withOptional(options),
    });
  }
}

/** Well-formed request that refers to something that does not exist (e.g. an unknown brand slug). */
export class UnprocessableEntityError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
      code: options.code ?? ERROR_CODES.UNPROCESSABLE_ENTITY,
      message: options.message ?? ERROR_MESSAGES.UNPROCESSABLE_ENTITY,
      ...withOptional(options),
    });
  }
}

export class TooManyRequestsError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
      code: options.code ?? ERROR_CODES.TOO_MANY_REQUESTS,
      message: options.message ?? ERROR_MESSAGES.TOO_MANY_REQUESTS,
      ...withOptional(options),
    });
  }
}

export class ServiceUnavailableError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.SERVICE_UNAVAILABLE,
      code: options.code ?? ERROR_CODES.SERVICE_UNAVAILABLE,
      message: options.message ?? ERROR_MESSAGES.SERVICE_UNAVAILABLE,
      ...withOptional(options),
    });
  }
}

/** Unexpected failure (programmer error). Never exposes its message in production. */
export class InternalError extends AppError {
  public constructor(options: HttpErrorOptions = {}) {
    super({
      statusCode: HTTP_STATUS.INTERNAL_SERVER_ERROR,
      code: options.code ?? ERROR_CODES.INTERNAL_ERROR,
      message: options.message ?? ERROR_MESSAGES.INTERNAL_ERROR,
      isOperational: false,
      ...withOptional(options),
    });
  }
}
