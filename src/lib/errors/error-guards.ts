/**
 * Error normalization boundary.
 *
 * This file (together with src/config/env.ts) is one of the only two places
 * where the `unknown` keyword is permitted. Anything thrown in the app flows
 * through `toAppError`, which narrows it immediately to an `AppError`.
 */
import { DatabaseError } from 'pg';
import { ZodError } from 'zod';
import {
  BODY_PARSER_ERROR_TYPES,
  ERROR_CODES,
  PG_ERROR_CODES,
} from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { ISSUE_PATH_SEPARATOR } from '../../constants/app.constants.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import { AppError } from './app-error.js';
import {
  BadRequestError,
  ConflictError,
  InternalError,
  PayloadTooLargeError,
  ValidationError,
} from './http-errors.js';

type PgErrorMapper = (error: DatabaseError) => AppError;

const PG_ERROR_MAPPERS: ReadonlyMap<string, PgErrorMapper> = new Map<string, PgErrorMapper>([
  [
    PG_ERROR_CODES.UNIQUE_VIOLATION,
    (cause) => new ConflictError({ message: ERROR_MESSAGES.CONFLICT, cause }),
  ],
  [
    PG_ERROR_CODES.FOREIGN_KEY_VIOLATION,
    (cause) => new ConflictError({ message: ERROR_MESSAGES.FOREIGN_KEY_VIOLATION, cause }),
  ],
  [
    PG_ERROR_CODES.NOT_NULL_VIOLATION,
    (cause) => new ValidationError({ message: ERROR_MESSAGES.NOT_NULL_VIOLATION, cause }),
  ],
  [
    PG_ERROR_CODES.CHECK_VIOLATION,
    (cause) => new ValidationError({ message: ERROR_MESSAGES.CHECK_VIOLATION, cause }),
  ],
  [
    PG_ERROR_CODES.INVALID_TEXT_REPRESENTATION,
    (cause) => new ValidationError({ message: ERROR_MESSAGES.INVALID_INPUT_SYNTAX, cause }),
  ],
]);

/** Error raised by express.json() / body-parser. */
interface BodyParserError extends Error {
  readonly type: string;
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

function isBodyParserError(value: unknown): value is BodyParserError {
  return value instanceof Error && 'type' in value && typeof value.type === 'string';
}

/** pg errors may arrive directly or wrapped (e.g. DrizzleQueryError.cause). */
function findDatabaseError(value: unknown): DatabaseError | undefined {
  if (value instanceof DatabaseError) {
    return value;
  }
  if (value instanceof Error && value.cause instanceof DatabaseError) {
    return value.cause;
  }
  return undefined;
}

/** True when the error is (or wraps) a PostgreSQL unique-constraint violation. */
export function isUniqueViolation(error: unknown): boolean {
  return findDatabaseError(error)?.code === PG_ERROR_CODES.UNIQUE_VIOLATION;
}

/** True when the error is (or wraps) a PostgreSQL foreign-key violation (e.g. a RESTRICT delete). */
export function isForeignKeyViolation(error: unknown): boolean {
  return findDatabaseError(error)?.code === PG_ERROR_CODES.FOREIGN_KEY_VIOLATION;
}

/** True when the error is (or wraps) a PostgreSQL CHECK-constraint violation. */
export function isCheckViolation(error: unknown): boolean {
  return findDatabaseError(error)?.code === PG_ERROR_CODES.CHECK_VIOLATION;
}

/** Name of the violated constraint when the error is (or wraps) a unique violation. */
export function getUniqueViolationConstraint(error: unknown): string | undefined {
  const databaseError = findDatabaseError(error);
  return databaseError?.code === PG_ERROR_CODES.UNIQUE_VIOLATION
    ? databaseError.constraint
    : undefined;
}

/** Convert zod issues into the public ErrorDetail shape. */
export function zodIssuesToDetails(error: ZodError, pathPrefix?: string): readonly ErrorDetail[] {
  return error.issues.map((issue) => {
    const segments = [...(pathPrefix === undefined ? [] : [pathPrefix]), ...issue.path.map(String)];
    return Object.freeze({
      path: segments.join(ISSUE_PATH_SEPARATOR),
      message: issue.message,
      code: issue.code,
    });
  });
}

function fromBodyParserError(error: BodyParserError): AppError {
  switch (error.type) {
    case BODY_PARSER_ERROR_TYPES.ENTITY_PARSE_FAILED:
      return new BadRequestError({
        code: ERROR_CODES.INVALID_JSON,
        message: ERROR_MESSAGES.INVALID_JSON,
        cause: error,
      });
    case BODY_PARSER_ERROR_TYPES.ENTITY_TOO_LARGE:
      return new PayloadTooLargeError({ cause: error });
    default:
      return new BadRequestError({ cause: error });
  }
}

function fromDatabaseError(error: DatabaseError): AppError {
  const mapper = error.code === undefined ? undefined : PG_ERROR_MAPPERS.get(error.code);
  return mapper === undefined ? new InternalError({ cause: error }) : mapper(error);
}

/**
 * Normalize anything that was thrown into an AppError.
 * - AppError        -> returned as-is
 * - ZodError        -> 400 VALIDATION_ERROR with field details
 * - body-parser     -> 400 INVALID_JSON / 413 PAYLOAD_TOO_LARGE
 * - pg DatabaseError-> mapped by SQLSTATE (23505 -> 409, ...), else 500
 * - anything else   -> 500 INTERNAL_ERROR (non-operational)
 */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof ZodError) {
    return new ValidationError({ details: zodIssuesToDetails(error), cause: error });
  }
  if (isBodyParserError(error)) {
    return fromBodyParserError(error);
  }
  const databaseError = findDatabaseError(error);
  if (databaseError !== undefined) {
    return fromDatabaseError(databaseError);
  }
  if (error instanceof Error) {
    return new InternalError({ cause: error });
  }
  return new InternalError();
}
