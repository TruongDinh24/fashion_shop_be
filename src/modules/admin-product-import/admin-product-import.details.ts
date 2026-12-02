/** Turns located problems into the public `ErrorDetail` list (capped) and the import errors. */
import {
  IMPORT_CONTEXT_KEYS,
  IMPORT_DETAIL_CODES,
  IMPORT_LIMITS,
  IMPORT_MESSAGES,
  SUMMARY_DETAIL_PATH,
} from '../../constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ConflictError, UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import type { ErrorDetail, ErrorDetailValue } from '../../types/api-response.types.js';
import { cellPath } from './admin-product-import.columns.js';
import type { CellProblem } from './admin-product-import.types.js';

export function toDetail(problem: CellProblem): ErrorDetail {
  const { location } = problem;
  const context: Record<string, ErrorDetailValue> = {
    [IMPORT_CONTEXT_KEYS.SHEET]: location.sheet,
    [IMPORT_CONTEXT_KEYS.ROW]: location.row,
    ...(location.column === undefined ? {} : { [IMPORT_CONTEXT_KEYS.COLUMN]: location.column }),
    ...(location.key === undefined ? {} : { [IMPORT_CONTEXT_KEYS.KEY]: location.key }),
  };
  return Object.freeze({
    path: cellPath(location),
    message: problem.message,
    code: problem.code,
    context,
  });
}

/**
 * At most `IMPORT_LIMITS.MAX_DETAILS` details; when there are more, a last entry with code
 * `details_truncated` gives the total.
 */
export function toCappedDetails(problems: readonly CellProblem[]): readonly ErrorDetail[] {
  const shown = problems.slice(0, IMPORT_LIMITS.MAX_DETAILS).map(toDetail);
  if (problems.length <= IMPORT_LIMITS.MAX_DETAILS) {
    return shown;
  }
  return [
    ...shown,
    {
      path: SUMMARY_DETAIL_PATH,
      message: IMPORT_MESSAGES.DETAILS_TRUNCATED,
      code: IMPORT_DETAIL_CODES.DETAILS_TRUNCATED,
      context: {
        [IMPORT_CONTEXT_KEYS.TOTAL]: problems.length,
        [IMPORT_CONTEXT_KEYS.SHOWN]: shown.length,
      },
    },
  ];
}

export function validationFailed(problems: readonly CellProblem[]): UnprocessableEntityError {
  return new UnprocessableEntityError({
    code: ERROR_CODES.IMPORT_VALIDATION_FAILED,
    message: IMPORT_MESSAGES.VALIDATION_FAILED,
    details: toCappedDetails(problems),
  });
}

export function importConflict(problems: readonly CellProblem[]): ConflictError {
  return new ConflictError({
    code: ERROR_CODES.IMPORT_CONFLICT,
    message: IMPORT_MESSAGES.CONFLICT,
    details: toCappedDetails(problems),
  });
}
