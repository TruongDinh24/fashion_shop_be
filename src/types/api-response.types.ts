import type { ErrorCode } from '../constants/error-codes.constants.js';

/** A machine-readable value attached to an error detail (e.g. an available stock count). */
export type ErrorDetailValue = string | number | readonly string[];

/** A single field-level problem attached to an error response. */
export interface ErrorDetail {
  readonly path: string;
  readonly message: string;
  readonly code?: string;
  /** Extra facts about the problem, e.g. `{ available: 2 }` or `{ from, to, allowed }`. */
  readonly context?: Readonly<Record<string, ErrorDetailValue>>;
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
