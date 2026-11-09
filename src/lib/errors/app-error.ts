import type { ErrorCode } from '../../constants/error-codes.constants.js';
import type { HttpStatus } from '../../constants/http-status.constants.js';
import type { ErrorDetail } from '../../types/api-response.types.js';

export interface AppErrorOptions {
  readonly statusCode: HttpStatus;
  readonly code: ErrorCode;
  readonly message: string;
  readonly details?: readonly ErrorDetail[];
  /**
   * Operational errors are expected failures (bad input, missing resource,
   * dependency down). Non-operational errors are programmer bugs and their
   * message/details are never exposed to clients in production.
   */
  readonly isOperational?: boolean;
  readonly cause?: Error;
}

/** Base class for every error the API knows how to render. */
export class AppError extends Error {
  public readonly statusCode: HttpStatus;
  public readonly code: ErrorCode;
  public readonly details: readonly ErrorDetail[] | undefined;
  public readonly isOperational: boolean;

  public constructor(options: AppErrorOptions) {
    super(options.message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details === undefined ? undefined : Object.freeze([...options.details]);
    this.isOperational = options.isOperational ?? true;
  }
}
