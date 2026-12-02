import type { ErrorCode } from '../../constants/error-codes.constants.js';
import { IN_USE_DETAIL_CODE } from '../../constants/admin-catalog.constants.js';
import type { Database } from '../../db/client.js';
import {
  getUniqueViolationConstraint,
  isForeignKeyViolation,
} from '../../lib/errors/error-guards.js';
import { ConflictError, InternalError } from '../../lib/errors/http-errors.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import type { Queryable } from './admin-catalog.types.js';

/** A specific 409: its machine-readable code and message, and optionally the field(s) at fault. */
export interface ConflictInfo {
  readonly code: ErrorCode;
  readonly message: string;
  readonly details?: readonly ErrorDetail[];
}

/** The 409 a `ConflictInfo` describes. */
export function conflictError(conflict: ConflictInfo, cause?: Error): ConflictError {
  return new ConflictError({
    code: conflict.code,
    message: conflict.message,
    ...(conflict.details === undefined ? {} : { details: conflict.details }),
    ...(cause === undefined ? {} : { cause }),
  });
}

/** Unique constraint name -> the 409 it should become. */
export type UniqueConflicts = ReadonlyMap<string, ConflictInfo>;

/** One kind of row that still refers to an entity (`path` names it, e.g. `products`). */
export interface Usage {
  readonly path: string;
  readonly count: number;
}

/**
 * Run `work` in one transaction: any error rolls everything back. A unique violation becomes a 409
 * that names what clashed; other errors pass through untouched.
 */
export async function runCatalogWrite<TResult>(
  db: Database,
  uniqueConflicts: UniqueConflicts,
  work: (tx: Queryable) => Promise<TResult>,
): Promise<TResult> {
  try {
    return await db.transaction((tx) => work(tx));
  } catch (error) {
    const constraint = getUniqueViolationConstraint(error);
    const conflict = constraint === undefined ? undefined : uniqueConflicts.get(constraint);
    if (conflict !== undefined) {
      throw conflictError(conflict, error instanceof Error ? error : undefined);
    }
    throw error;
  }
}

/**
 * Like `runCatalogWrite` for a DELETE: a RESTRICT foreign-key violation (a row started to refer to
 * the entity after the explicit check) is reported as the same 409 `*_IN_USE` as the check itself.
 */
export async function runCatalogDelete<TResult>(
  db: Database,
  inUse: ConflictInfo,
  work: (tx: Queryable) => Promise<TResult>,
): Promise<TResult> {
  try {
    return await db.transaction((tx) => work(tx));
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      throw new ConflictError({
        code: inUse.code,
        message: inUse.message,
        ...(error instanceof Error ? { cause: error } : {}),
      });
    }
    throw error;
  }
}

/** 409 `*_IN_USE` whose details give the number of rows of every kind that still refer to it. */
export function inUseError(inUse: ConflictInfo, usages: readonly Usage[]): ConflictError {
  const details: readonly ErrorDetail[] = usages
    .filter((usage) => usage.count > 0)
    .map((usage) =>
      Object.freeze({
        path: usage.path,
        message: `${String(usage.count)} ${usage.path}`,
        code: IN_USE_DETAIL_CODE,
      }),
    );
  return new ConflictError({ code: inUse.code, message: inUse.message, details });
}

/** The value of a row that was just written; absent means a bug, not a client error. */
export function requireValue<TValue>(value: TValue | undefined): TValue {
  if (value === undefined) {
    throw new InternalError();
  }
  return value;
}
