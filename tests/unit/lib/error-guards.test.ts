import { DatabaseError } from 'pg';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ERROR_CODES, PG_ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { AppError } from '../../../src/lib/errors/app-error.js';
import { isAppError, toAppError } from '../../../src/lib/errors/error-guards.js';
import { ConflictError, NotFoundError } from '../../../src/lib/errors/http-errors.js';

function pgError(code: string | undefined): DatabaseError {
  const error = new DatabaseError('pg failure', 0, 'error');
  error.code = code;
  return error;
}

function bodyParserError(type: string): Error {
  return Object.assign(new SyntaxError('parse failure'), { type });
}

describe('isAppError', () => {
  it('detects AppError instances only', () => {
    expect(isAppError(new NotFoundError())).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
    expect(isAppError('x')).toBe(false);
  });
});

describe('toAppError', () => {
  it('returns AppError instances unchanged', () => {
    const error = new ConflictError();
    expect(toAppError(error)).toBe(error);
  });

  it('maps ZodError to 400 VALIDATION_ERROR with field details', () => {
    const result = z.object({ name: z.string() }).safeParse({ name: 1 });
    if (result.success) {
      throw new Error('expected failure');
    }

    const appError = toAppError(result.error);

    expect(appError.statusCode).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(appError.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(appError.details).toEqual([
      expect.objectContaining({ path: 'name', code: 'invalid_type' }),
    ]);
  });

  it('maps malformed JSON body errors to 400 INVALID_JSON', () => {
    const appError = toAppError(bodyParserError('entity.parse.failed'));
    expect(appError.statusCode).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(appError.code).toBe(ERROR_CODES.INVALID_JSON);
  });

  it('maps oversized bodies to 413', () => {
    const appError = toAppError(bodyParserError('entity.too.large'));
    expect(appError.statusCode).toBe(HTTP_STATUS.PAYLOAD_TOO_LARGE);
    expect(appError.code).toBe(ERROR_CODES.PAYLOAD_TOO_LARGE);
  });

  it('maps other body-parser errors to 400 BAD_REQUEST', () => {
    const appError = toAppError(bodyParserError('charset.unsupported'));
    expect(appError.statusCode).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(appError.code).toBe(ERROR_CODES.BAD_REQUEST);
  });

  it.each([
    [PG_ERROR_CODES.UNIQUE_VIOLATION, HTTP_STATUS.CONFLICT, ERROR_CODES.CONFLICT],
    [PG_ERROR_CODES.FOREIGN_KEY_VIOLATION, HTTP_STATUS.CONFLICT, ERROR_CODES.CONFLICT],
    [PG_ERROR_CODES.NOT_NULL_VIOLATION, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR],
    [PG_ERROR_CODES.CHECK_VIOLATION, HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR],
    [
      PG_ERROR_CODES.INVALID_TEXT_REPRESENTATION,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
    ],
  ])('maps pg SQLSTATE %s to %i %s', (sqlState, status, code) => {
    const appError = toAppError(pgError(sqlState));
    expect(appError.statusCode).toBe(status);
    expect(appError.code).toBe(code);
    expect(appError.isOperational).toBe(true);
  });

  it('unwraps pg errors wrapped as `cause` (e.g. DrizzleQueryError)', () => {
    const wrapped = new Error('query failed', { cause: pgError(PG_ERROR_CODES.UNIQUE_VIOLATION) });
    expect(toAppError(wrapped).statusCode).toBe(HTTP_STATUS.CONFLICT);
  });

  it.each([['XX000'], [undefined]])('maps unmapped pg code %s to 500', (sqlState) => {
    const appError = toAppError(pgError(sqlState));
    expect(appError.statusCode).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
    expect(appError.isOperational).toBe(false);
  });

  it('wraps generic errors as non-operational 500 keeping the cause', () => {
    const cause = new TypeError('boom');
    const appError = toAppError(cause);

    expect(appError).toBeInstanceOf(AppError);
    expect(appError.statusCode).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
    expect(appError.code).toBe(ERROR_CODES.INTERNAL_ERROR);
    expect(appError.isOperational).toBe(false);
    expect(appError.cause).toBe(cause);
  });

  it.each([['a string'], [42], [null], [undefined], [{ some: 'object' }]])(
    'maps non-Error throwable %s to 500',
    (thrown) => {
      const appError = toAppError(thrown);
      expect(appError.statusCode).toBe(HTTP_STATUS.INTERNAL_SERVER_ERROR);
      expect(appError.cause).toBeUndefined();
    },
  );
});
