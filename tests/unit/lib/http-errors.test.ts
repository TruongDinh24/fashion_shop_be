import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { AppError } from '../../../src/lib/errors/app-error.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  InternalError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../../../src/lib/errors/http-errors.js';

describe('http errors', () => {
  it.each([
    [BadRequestError, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.BAD_REQUEST],
    [ValidationError, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR],
    [PayloadTooLargeError, HTTP_STATUS.PAYLOAD_TOO_LARGE, ERROR_CODES.PAYLOAD_TOO_LARGE],
    [UnauthorizedError, HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.UNAUTHORIZED],
    [ForbiddenError, HTTP_STATUS.FORBIDDEN, ERROR_CODES.FORBIDDEN],
    [NotFoundError, HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND],
    [ConflictError, HTTP_STATUS.CONFLICT, ERROR_CODES.CONFLICT],
    [TooManyRequestsError, HTTP_STATUS.TOO_MANY_REQUESTS, ERROR_CODES.TOO_MANY_REQUESTS],
    [ServiceUnavailableError, HTTP_STATUS.SERVICE_UNAVAILABLE, ERROR_CODES.SERVICE_UNAVAILABLE],
    [InternalError, HTTP_STATUS.INTERNAL_SERVER_ERROR, ERROR_CODES.INTERNAL_ERROR],
  ])('%o has the expected defaults', (ErrorClass, status, code) => {
    const error = new ErrorClass();

    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.statusCode).toBe(status);
    expect(error.code).toBe(code);
    expect(error.name).toBe(ErrorClass.name);
    expect(error.message.length).toBeGreaterThan(0);
    expect(error.details).toBeUndefined();
  });

  it('accepts overrides and freezes details', () => {
    const cause = new Error('root');
    const error = new ServiceUnavailableError({
      code: ERROR_CODES.DB_UNAVAILABLE,
      message: 'custom',
      details: [{ path: 'db', message: 'down' }],
      cause,
    });

    expect(error.code).toBe(ERROR_CODES.DB_UNAVAILABLE);
    expect(error.message).toBe('custom');
    expect(error.cause).toBe(cause);
    expect(error.details).toEqual([{ path: 'db', message: 'down' }]);
    expect(Object.isFrozen(error.details)).toBe(true);
  });

  it('marks only InternalError as non-operational', () => {
    expect(new InternalError().isOperational).toBe(false);
    expect(new NotFoundError().isOperational).toBe(true);
  });
});
