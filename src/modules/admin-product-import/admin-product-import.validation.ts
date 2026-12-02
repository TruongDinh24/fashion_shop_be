/**
 * Validates each candidate with the SAME schema as POST /admin/products and maps every issue
 * back to the cell it came from; then the checks that span products (sku and explicit slug
 * used twice in the file) and the image -> variant links.
 */
import type { z } from 'zod';
import {
  IMPORT_DETAIL_CODES,
  IMPORT_KEY_FIELDS,
  IMPORT_MESSAGES,
} from '../../constants/admin-product-import.constants.js';
import { ADMIN_PRODUCT_MESSAGES } from '../../constants/admin-products.constants.js';
import { createProductBodySchema } from '../admin-products/admin-products.schemas.js';
import { rowLocation, toProductBody } from './admin-product-import.grouping.js';
import type {
  BodyPath,
  CandidateProduct,
  CellLocation,
  CellProblem,
  ValidatedProduct,
  ValidationOutcome,
} from './admin-product-import.types.js';

const { VARIANTS, IMAGES, KEY, PRODUCT_KEY, SKU, SLUG, VARIANT_SKU } = IMPORT_KEY_FIELDS;

type CustomParams = Readonly<Partial<Record<string, string | number | boolean>>>;

/** Cell of a body path: `['variants', 2, 'sku']` -> the sku cell of the third variant row. */
export function locateIssue(candidate: CandidateProduct, path: BodyPath): CellLocation {
  const [head, index, field] = path;
  if ((head === VARIANTS || head === IMAGES) && typeof index === 'number') {
    const row = (head === VARIANTS ? candidate.variants : candidate.images)[index];
    if (row !== undefined) {
      return rowLocation(row, typeof field === 'string' ? field : PRODUCT_KEY, candidate.key);
    }
  }
  if (typeof head === 'string' && head !== VARIANTS && head !== IMAGES) {
    return rowLocation(candidate.row, head, candidate.key);
  }
  return rowLocation(candidate.row, KEY, candidate.key);
}

/** The schema's own code (`duplicate_item`, `slug_not_derivable`) for custom issues. */
function issueCode(issue: z.core.$ZodIssue): string {
  if (issue.code !== 'custom') {
    return issue.code;
  }
  const params: CustomParams | undefined = issue.params;
  const custom = params?.code;
  return typeof custom === 'string' ? custom : issue.code;
}

function problemAt(
  candidate: CandidateProduct,
  path: BodyPath,
  code: string,
  message: string,
): CellProblem {
  return { location: locateIssue(candidate, path), code, message };
}

/** Images that name a sku their own product does not have. */
function imageVariantProblems(product: ValidatedProduct): readonly CellProblem[] {
  const skus = new Set(product.input.variants.map((variant) => variant.sku));
  return product.input.images.flatMap((image, index) =>
    image.variantSku === undefined || skus.has(image.variantSku)
      ? []
      : [
          problemAt(
            product.candidate,
            [IMAGES, index, VARIANT_SKU],
            IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND,
            ADMIN_PRODUCT_MESSAGES.UNKNOWN_IMAGE_VARIANT,
          ),
        ],
  );
}

/** A sku or an explicit slug that an EARLIER product of the file already uses. */
function crossProductProblems(products: readonly ValidatedProduct[]): readonly CellProblem[] {
  const skus = new Set<string>();
  const slugs = new Set<string>();
  const problems: CellProblem[] = [];
  for (const { candidate, input } of products) {
    if (input.slug !== undefined) {
      if (slugs.has(input.slug)) {
        problems.push(
          problemAt(
            candidate,
            [SLUG],
            IMPORT_DETAIL_CODES.DUPLICATE_ITEM,
            IMPORT_MESSAGES.DUPLICATE_SLUG,
          ),
        );
      }
      slugs.add(input.slug);
    }
    input.variants.forEach((variant, index) => {
      if (skus.has(variant.sku)) {
        problems.push(
          problemAt(
            candidate,
            [VARIANTS, index, SKU],
            IMPORT_DETAIL_CODES.DUPLICATE_ITEM,
            IMPORT_MESSAGES.DUPLICATE_SKU,
          ),
        );
      }
    });
    input.variants.forEach((variant) => skus.add(variant.sku));
  }
  return problems;
}

/** Products that passed the schema, and every problem found (in file order). */
export function validateCandidates(candidates: readonly CandidateProduct[]): ValidationOutcome {
  const problems: CellProblem[] = [];
  const products: ValidatedProduct[] = [];
  for (const candidate of candidates) {
    const result = createProductBodySchema.safeParse(toProductBody(candidate));
    if (result.success) {
      products.push({ candidate, input: result.data });
    } else {
      problems.push(
        ...result.error.issues.map((issue) =>
          problemAt(candidate, issue.path, issueCode(issue), issue.message),
        ),
      );
    }
  }
  problems.push(...products.flatMap(imageVariantProblems), ...crossProductProblems(products));
  return { products, problems };
}
