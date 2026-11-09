import { REFERENCE_ERROR_CODE } from '../../constants/admin-products.constants.js';
import {
  ADMIN_CATALOG_FIELDS,
  ADMIN_CATALOG_MESSAGES,
  PARENT_INVALID_DETAIL_CODE,
} from '../../constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import { referenceDetail } from '../admin-products/admin-products.references.js';

/** What the database says about a requested parent change (read inside the write transaction). */
export interface CategoryParentFacts {
  /** The category being changed; `undefined` while it is being created. */
  readonly categoryId: string | undefined;
  /** The new parent; `null` makes the category top-level. */
  readonly requestedParentId: string | null;
  /** The requested parent as stored, `undefined` when no such category exists. */
  readonly parent: { readonly id: string; readonly parentId: string | null } | undefined;
  /** Direct sub-categories of `categoryId` (0 for a new category). */
  readonly childCount: number;
}

function parentProblem(message: string, code: string): ErrorDetail {
  return referenceDetail([ADMIN_CATALOG_FIELDS.PARENT_ID], message, code);
}

/**
 * The tree has two levels, so a parent must be a top-level category and a category that has
 * sub-categories of its own cannot become one. Those two rules also make cycles impossible.
 * Returns every problem found; empty means the parent is acceptable.
 */
export function findCategoryParentProblems(facts: CategoryParentFacts): readonly ErrorDetail[] {
  if (facts.requestedParentId === null) {
    return [];
  }
  if (facts.categoryId !== undefined && facts.requestedParentId === facts.categoryId) {
    return [parentProblem(ADMIN_CATALOG_MESSAGES.PARENT_IS_SELF, PARENT_INVALID_DETAIL_CODE)];
  }
  if (facts.parent === undefined) {
    return [parentProblem(ADMIN_CATALOG_MESSAGES.PARENT_NOT_FOUND, REFERENCE_ERROR_CODE)];
  }

  const problems: ErrorDetail[] = [];
  if (facts.parent.parentId !== null) {
    problems.push(
      parentProblem(ADMIN_CATALOG_MESSAGES.PARENT_NOT_TOP_LEVEL, PARENT_INVALID_DETAIL_CODE),
    );
  }
  if (facts.childCount > 0) {
    problems.push(
      parentProblem(ADMIN_CATALOG_MESSAGES.CATEGORY_HAS_CHILDREN, PARENT_INVALID_DETAIL_CODE),
    );
  }
  return problems;
}

/** 422 `CATEGORY_PARENT_INVALID` listing every problem, or nothing when the parent is fine. */
export function assertValidCategoryParent(facts: CategoryParentFacts): void {
  const details = findCategoryParentProblems(facts);
  if (details.length > 0) {
    throw new UnprocessableEntityError({
      code: ERROR_CODES.CATEGORY_PARENT_INVALID,
      message: ADMIN_CATALOG_MESSAGES.CATEGORY_PARENT_INVALID,
      details,
    });
  }
}
