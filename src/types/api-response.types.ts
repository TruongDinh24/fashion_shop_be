import type { ErrorCode } from '../constants/error-codes.constants.js';

/** A single field-level problem attached to an error response. */
export interface ErrorDetail {
  readonly path: string;
  readonly message: string;
  readonly code?: string;
}

/** Shape of every successful JSON response. */
export interface SuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
  readonly meta: {
    readonly requestId: string;
  };
}

/** Shape of every error JSON response. */
export interface ErrorEnvelope {
  readonly success: false;
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly requestId: string;
    readonly details?: readonly ErrorDetail[];
    readonly stack?: string;
  };
}
