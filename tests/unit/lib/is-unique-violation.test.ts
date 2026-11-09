import { DatabaseError } from 'pg';
import { describe, expect, it } from 'vitest';
import { PG_ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { isUniqueViolation } from '../../../src/lib/errors/error-guards.js';

function pgError(code: string): DatabaseError {
  const error = new DatabaseError('pg failure', 0, 'error');
  error.code = code;
  return error;
}

describe('isUniqueViolation', () => {
  it('detects a direct unique violation', () => {
    expect(isUniqueViolation(pgError(PG_ERROR_CODES.UNIQUE_VIOLATION))).toBe(true);
  });

  it('detects a violation wrapped as `cause` (Drizzle style)', () => {
    const wrapped = new Error('Failed query', { cause: pgError(PG_ERROR_CODES.UNIQUE_VIOLATION) });

    expect(isUniqueViolation(wrapped)).toBe(true);
  });

  it('ignores other database errors and non-database errors', () => {
    expect(isUniqueViolation(pgError(PG_ERROR_CODES.FOREIGN_KEY_VIOLATION))).toBe(false);
    expect(isUniqueViolation(new Error('boom'))).toBe(false);
    expect(isUniqueViolation('string')).toBe(false);
  });
});
