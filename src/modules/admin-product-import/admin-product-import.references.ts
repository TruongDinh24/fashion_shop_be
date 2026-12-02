/**
 * Pure helpers around the ONE batch lookup of the import: what to look up, which references
 * are unknown, which skus/slugs already exist, and the resolved ids of each product.
 */
import {
  IMPORT_DETAIL_CODES,
  IMPORT_KEY_FIELDS,
  IMPORT_MESSAGES,
} from '../../constants/admin-product-import.constants.js';
import {
  ADMIN_PRODUCT_MESSAGES,
  REFERENCE_FIELDS,
} from '../../constants/admin-products.constants.js';
import type { ResolvedReferences } from '../admin-products/admin-products.references.js';
import type {
  BodyPath,
  CatalogLookup,
  CellProblem,
  LookupRequest,
  ValidatedProduct,
} from './admin-product-import.types.js';
import { locateIssue } from './admin-product-import.validation.js';

const unique = (values: readonly string[]): readonly string[] => [...new Set(values)];

export function collectLookupRequest(products: readonly ValidatedProduct[]): LookupRequest {
  const inputs = products.map((product) => product.input);
  const variants = inputs.flatMap((input) => input.variants);
  return {
    brands: unique(inputs.map((input) => input.brand)),
    categories: unique(inputs.map((input) => input.category)),
    sports: unique(inputs.flatMap((input) => input.sports)),
    colors: unique(variants.map((variant) => variant.color)),
    skus: unique(variants.map((variant) => variant.sku)),
    slugs: unique(inputs.flatMap((input) => (input.slug === undefined ? [] : [input.slug]))),
  };
}

function problem(
  product: ValidatedProduct,
  path: BodyPath,
  code: string,
  message: string,
): CellProblem {
  return { location: locateIssue(product.candidate, path), code, message };
}

function unknownReferences(product: ValidatedProduct, lookup: CatalogLookup): CellProblem[] {
  const { input } = product;
  const missing = (path: BodyPath, message: string): CellProblem =>
    problem(product, path, IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND, message);
  return [
    ...(lookup.brands.has(input.brand)
      ? []
      : [missing([REFERENCE_FIELDS.BRAND], ADMIN_PRODUCT_MESSAGES.UNKNOWN_BRAND)]),
    ...(lookup.categories.has(input.category)
      ? []
      : [missing([REFERENCE_FIELDS.CATEGORY], ADMIN_PRODUCT_MESSAGES.UNKNOWN_CATEGORY)]),
    ...input.sports.flatMap((slug, index) =>
      lookup.sports.has(slug)
        ? []
        : [missing([REFERENCE_FIELDS.SPORTS, index], ADMIN_PRODUCT_MESSAGES.UNKNOWN_SPORT)],
    ),
    ...input.variants.flatMap((variant, index) =>
      lookup.colors.has(variant.color)
        ? []
        : [
            missing(
              [REFERENCE_FIELDS.VARIANTS, index, REFERENCE_FIELDS.VARIANT_COLOR],
              ADMIN_PRODUCT_MESSAGES.UNKNOWN_COLOR,
            ),
          ],
    ),
  ];
}

/** Brands, categories, sports and colors that do not exist (422). */
export function referenceProblems(
  products: readonly ValidatedProduct[],
  lookup: CatalogLookup,
): readonly CellProblem[] {
  return products.flatMap((product) => unknownReferences(product, lookup));
}

/** Skus and explicit slugs that the database already has (409). */
export function conflictProblems(
  products: readonly ValidatedProduct[],
  lookup: CatalogLookup,
): readonly CellProblem[] {
  return products.flatMap((product) => [
    ...(product.input.slug !== undefined && lookup.existingSlugs.has(product.input.slug)
      ? [
          problem(
            product,
            [IMPORT_KEY_FIELDS.SLUG],
            IMPORT_DETAIL_CODES.ALREADY_EXISTS,
            IMPORT_MESSAGES.SLUG_EXISTS,
          ),
        ]
      : []),
    ...product.input.variants.flatMap((variant, index) =>
      lookup.existingSkus.has(variant.sku)
        ? [
            problem(
              product,
              [IMPORT_KEY_FIELDS.VARIANTS, index, IMPORT_KEY_FIELDS.SKU],
              IMPORT_DETAIL_CODES.ALREADY_EXISTS,
              IMPORT_MESSAGES.SKU_EXISTS,
            ),
          ]
        : [],
    ),
  ]);
}

/** Ids of one product's references; only call it once `referenceProblems` found nothing. */
export function resolvedReferences(
  product: ValidatedProduct,
  lookup: CatalogLookup,
): ResolvedReferences {
  const { input } = product;
  return {
    brandId: lookup.brands.get(input.brand),
    categoryId: lookup.categories.get(input.category),
    sportIds: input.sports.flatMap((slug) => {
      const id = lookup.sports.get(slug);
      return id === undefined ? [] : [id];
    }),
    details: [],
  };
}
