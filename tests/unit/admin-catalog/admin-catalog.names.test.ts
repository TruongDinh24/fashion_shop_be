import { describe, expect, it } from 'vitest';
import {
  ADMIN_CATALOG_MESSAGES,
  NAME_FIELD,
  NAME_TAKEN_DETAIL_CODE,
} from '../../../src/constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { ConflictError } from '../../../src/lib/errors/http-errors.js';
import { nameTakenConflict } from '../../../src/modules/admin-catalog/admin-catalog.names.js';
import { conflictError } from '../../../src/modules/admin-catalog/admin-catalog.transaction.js';

const BRAND_NAME_TAKEN = {
  code: ERROR_CODES.BRAND_NAME_TAKEN,
  message: ADMIN_CATALOG_MESSAGES.BRAND_NAME_TAKEN,
} as const;

describe('nameTakenConflict', () => {
  it('keeps code and message and points one detail at the name field', () => {
    const conflict = nameTakenConflict(BRAND_NAME_TAKEN, [NAME_FIELD]);

    expect(conflict.code).toBe(ERROR_CODES.BRAND_NAME_TAKEN);
    expect(conflict.message).toBe(ADMIN_CATALOG_MESSAGES.BRAND_NAME_TAKEN);
    expect(conflict.details).toEqual([
      {
        path: NAME_FIELD,
        message: ADMIN_CATALOG_MESSAGES.NAME_TAKEN_DETAIL,
        code: NAME_TAKEN_DETAIL_CODE,
      },
    ]);
  });

  it('joins a nested path with dots', () => {
    const conflict = nameTakenConflict(
      { code: ERROR_CODES.SPORT_NAME_TAKEN, message: ADMIN_CATALOG_MESSAGES.SPORT_NAME_TAKEN },
      ['items', 0, NAME_FIELD],
    );

    expect(conflict.details?.[0]?.path).toBe('items.0.name');
  });

  it('is frozen', () => {
    expect(Object.isFrozen(nameTakenConflict(BRAND_NAME_TAKEN, [NAME_FIELD]))).toBe(true);
  });
});

describe('conflictError', () => {
  it('builds a 409 with the code, message and details of the conflict', () => {
    const error = conflictError(nameTakenConflict(BRAND_NAME_TAKEN, [NAME_FIELD]));

    expect(error).toBeInstanceOf(ConflictError);
    expect(error.statusCode).toBe(HTTP_STATUS.CONFLICT);
    expect(error.code).toBe(ERROR_CODES.BRAND_NAME_TAKEN);
    expect(error.details?.[0]?.path).toBe(NAME_FIELD);
  });

  it('omits details when the conflict has none and keeps the cause', () => {
    const cause = new Error('duplicate key');

    const error = conflictError(BRAND_NAME_TAKEN, cause);

    expect(error.details).toBeUndefined();
    expect(error.cause).toBe(cause);
  });
});
