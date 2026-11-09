import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { SLUG_RULES } from '../../../src/constants/admin-products.constants.js';
import { UnprocessableEntityError } from '../../../src/lib/errors/http-errors.js';
import { deriveSlugBase } from '../../../src/modules/admin-catalog/admin-catalog.slugs.js';

function capture(action: () => string): UnprocessableEntityError | undefined {
  try {
    action();
  } catch (error) {
    return error instanceof UnprocessableEntityError ? error : undefined;
  }
  return undefined;
}

describe('deriveSlugBase', () => {
  it('strips accents, maps đ and dashes the rest', () => {
    expect(deriveSlugBase('Giày chạy bộ Đẹp', ['name'])).toBe('giay-chay-bo-dep');
  });

  it('shortens long names so a collision suffix still fits the column', () => {
    const base = deriveSlugBase('a'.repeat(300), ['name']);

    expect(base.length).toBeLessThanOrEqual(SLUG_RULES.BASE_MAX_LENGTH);
  });

  it('does not leave a dash at the end after shortening', () => {
    const name = `${'a'.repeat(SLUG_RULES.BASE_MAX_LENGTH - 1)} bbbb`;

    expect(deriveSlugBase(name, ['name']).endsWith(SLUG_RULES.SEPARATOR)).toBe(false);
  });

  it('answers 422 when nothing usable is left, naming the offending path', () => {
    const error = capture(() => deriveSlugBase('!!!', ['translations', 'vi', 'slug']));

    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error?.code).toBe(ERROR_CODES.UNPROCESSABLE_ENTITY);
    expect(error?.details?.[0]?.path).toBe('translations.vi.slug');
  });
});
