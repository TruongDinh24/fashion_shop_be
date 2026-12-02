import { like, or, eq } from 'drizzle-orm';
import {
  ADMIN_PRODUCT_MESSAGES,
  EMPTY_SLUG_CODE,
  REFERENCE_FIELDS,
  SLUG_RULES,
} from '../../constants/admin-products.constants.js';
import { products } from '../../db/schema/index.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import { slugify, uniqueSlug } from '../../lib/slug.js';
import { referenceDetail } from './admin-products.references.js';
import type { Queryable } from './admin-products.types.js';

/**
 * Slug for a product name: the name's slug, or `-2`, `-3` ... when taken. A concurrent insert
 * can still win the same slug; the unique constraint then answers 409.
 * @throws UnprocessableEntityError when the name has no letter or digit to derive a slug from
 */
export async function availableSlug(db: Queryable, name: string): Promise<string> {
  const base = slugify(name)
    .slice(0, SLUG_RULES.BASE_MAX_LENGTH)
    .replace(SLUG_RULES.EDGE_SEPARATORS, '');
  if (base === '') {
    throw new UnprocessableEntityError({
      details: [
        referenceDetail(
          [REFERENCE_FIELDS.SLUG],
          ADMIN_PRODUCT_MESSAGES.SLUG_NOT_DERIVABLE,
          EMPTY_SLUG_CODE,
        ),
      ],
    });
  }
  const rows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(or(eq(products.slug, base), like(products.slug, `${base}${SLUG_RULES.SEPARATOR}%`)));
  return uniqueSlug(base, new Set(rows.map((row) => row.slug)));
}
