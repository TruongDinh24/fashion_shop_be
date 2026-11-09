import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { UnprocessableEntityError } from '../../../src/lib/errors/http-errors.js';
import {
  assertValidCategoryParent,
  findCategoryParentProblems,
  type CategoryParentFacts,
} from '../../../src/modules/admin-catalog/admin-categories.rules.js';

const CATEGORY_ID = '11111111-1111-4111-8111-111111111111';
const PARENT_ID = '22222222-2222-4222-8222-222222222222';
const GRANDPARENT_ID = '33333333-3333-4333-8333-333333333333';

function captureUnprocessable(action: () => void): UnprocessableEntityError | undefined {
  try {
    action();
  } catch (error) {
    return error instanceof UnprocessableEntityError ? error : undefined;
  }
  return undefined;
}

const facts = (overrides: Partial<CategoryParentFacts>): CategoryParentFacts => ({
  categoryId: CATEGORY_ID,
  requestedParentId: PARENT_ID,
  parent: { id: PARENT_ID, parentId: null },
  childCount: 0,
  ...overrides,
});

describe('findCategoryParentProblems', () => {
  it('accepts moving to the top level', () => {
    expect(
      findCategoryParentProblems(
        facts({ requestedParentId: null, parent: undefined, childCount: 3 }),
      ),
    ).toEqual([]);
  });

  it('accepts a top-level parent for a category without children', () => {
    expect(findCategoryParentProblems(facts({}))).toEqual([]);
  });

  it('accepts a parent for a category that does not exist yet (create)', () => {
    expect(findCategoryParentProblems(facts({ categoryId: undefined }))).toEqual([]);
  });

  it('rejects a category that is its own parent', () => {
    const problems = findCategoryParentProblems(
      facts({ requestedParentId: CATEGORY_ID, parent: { id: CATEGORY_ID, parentId: null } }),
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe('parentId');
  });

  it('rejects an unknown parent', () => {
    const problems = findCategoryParentProblems(facts({ parent: undefined }));

    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe('parentId');
  });

  it('rejects a parent that is itself a sub-category (the tree has two levels)', () => {
    const problems = findCategoryParentProblems(
      facts({ parent: { id: PARENT_ID, parentId: GRANDPARENT_ID } }),
    );

    expect(problems).toHaveLength(1);
  });

  it('rejects giving a parent to a category that already has sub-categories (would be 3 levels)', () => {
    const problems = findCategoryParentProblems(facts({ childCount: 2 }));

    expect(problems).toHaveLength(1);
  });

  it('rejects making a category the child of its own child (a cycle)', () => {
    // The requested parent is a sub-category of this category: it is not top-level.
    const problems = findCategoryParentProblems(
      facts({ parent: { id: PARENT_ID, parentId: CATEGORY_ID }, childCount: 1 }),
    );

    expect(problems.length).toBeGreaterThanOrEqual(1);
  });
});

describe('assertValidCategoryParent', () => {
  it('does nothing when the parent is valid', () => {
    expect(() => {
      assertValidCategoryParent(facts({}));
    }).not.toThrow();
  });

  it('throws a 422 CATEGORY_PARENT_INVALID listing every problem', () => {
    const error = captureUnprocessable(() => {
      assertValidCategoryParent(facts({ parent: undefined }));
    });

    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error?.statusCode).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(error?.code).toBe(ERROR_CODES.CATEGORY_PARENT_INVALID);
    expect(error?.details).toHaveLength(1);
  });
});
