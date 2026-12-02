import {
  ADMIN_PRODUCT_MESSAGES,
  EMPTY_SLUG_CODE,
  SLUG_RULES,
} from '../../constants/admin-products.constants.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import { slugify } from '../../lib/slug.js';
import { referenceDetail } from '../admin-products/admin-products.references.js';

/**
 * The slug a name turns into, shortened so a `-NN` collision suffix still fits the column.
 * Answers 422 (naming `path`) when the name has no letter or digit to build a slug from.
 */
export function deriveSlugBase(name: string, path: readonly (string | number)[]): string {
  const base = slugify(name)
    .slice(0, SLUG_RULES.BASE_MAX_LENGTH)
    .replace(SLUG_RULES.EDGE_SEPARATORS, '');
  if (base === '') {
    throw new UnprocessableEntityError({
      details: [referenceDetail(path, ADMIN_PRODUCT_MESSAGES.SLUG_NOT_DERIVABLE, EMPTY_SLUG_CODE)],
    });
  }
  return base;
}
