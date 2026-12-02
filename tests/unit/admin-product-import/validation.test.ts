import { describe, expect, it } from 'vitest';
import {
  IMPORT_DETAIL_CODES,
  IMPORT_SHEETS,
} from '../../../src/constants/admin-product-import.constants.js';
import { DEFAULT_PRODUCT_STATUS } from '../../../src/constants/catalog.constants.js';
import { groupRows } from '../../../src/modules/admin-product-import/admin-product-import.grouping.js';
import type {
  ImportRow,
  ValidationOutcome,
} from '../../../src/modules/admin-product-import/admin-product-import.types.js';
import { validateCandidates } from '../../../src/modules/admin-product-import/admin-product-import.validation.js';
import { imageRow, omitField, productRow, variantRow } from '../../helpers/import-rows.js';

function validate(
  products: readonly ImportRow[],
  variants: readonly ImportRow[],
  images: readonly ImportRow[] = [],
): ValidationOutcome {
  const grouped = groupRows(products, variants, images);
  expect(grouped.problems).toEqual([]);
  return validateCandidates(grouped.candidates);
}

function locations(outcome: ValidationOutcome) {
  return outcome.problems.map((problem) => ({
    code: problem.code,
    sheet: problem.location.sheet,
    cell: `${problem.location.column ?? ''}${problem.location.row}`,
  }));
}

describe('validateCandidates', () => {
  it('parses valid products with the schema defaults', () => {
    const outcome = validate([productRow(2, 'P1')], [variantRow(2, 'P1', 'A-1')]);

    expect(outcome.problems).toEqual([]);
    expect(outcome.products).toHaveLength(1);
    expect(outcome.products[0]?.input).toMatchObject({
      status: DEFAULT_PRODUCT_STATUS,
      description: '',
      sports: [],
      images: [],
      variants: [{ sku: 'A-1', stockQuantity: 0 }],
    });
  });

  it('maps schema issues to the cells they come from', () => {
    const outcome = validate(
      [productRow(2, 'P1', { gender: 'robot', basePrice: 'cheap', sports: ['Bad Slug!'] })],
      [variantRow(2, 'P1', 'A-1'), omitField(variantRow(3, 'P1', 'A-2'), 'size')],
    );

    expect(locations(outcome)).toEqual(
      expect.arrayContaining([
        { code: 'invalid_value', sheet: IMPORT_SHEETS.PRODUCTS, cell: 'E2' },
        { code: 'invalid_type', sheet: IMPORT_SHEETS.PRODUCTS, cell: 'G2' },
        { code: 'invalid_format', sheet: IMPORT_SHEETS.PRODUCTS, cell: 'J2' },
        { code: 'invalid_type', sheet: IMPORT_SHEETS.VARIANTS, cell: 'C3' },
      ]),
    );
    expect(outcome.problems.every((problem) => problem.location.key === 'P1')).toBe(true);
  });

  it('keeps the schema custom code (duplicate sku inside one product)', () => {
    const outcome = validate(
      [productRow(2, 'P1')],
      [variantRow(2, 'P1', 'A-1'), variantRow(3, 'P1', 'A-1', { size: 'other' })],
    );
    expect(locations(outcome)).toEqual([
      { code: IMPORT_DETAIL_CODES.DUPLICATE_ITEM, sheet: IMPORT_SHEETS.VARIANTS, cell: 'B3' },
    ]);
  });

  it('maps a whole-product refinement to its field (slug not derivable)', () => {
    const outcome = validate([productRow(2, 'P1', { name: '!!!' })], [variantRow(2, 'P1', 'A-1')]);
    expect(locations(outcome)).toEqual([
      { code: IMPORT_DETAIL_CODES.SLUG_NOT_DERIVABLE, sheet: IMPORT_SHEETS.PRODUCTS, cell: 'C2' },
    ]);
  });

  it('reports a sku used by two products at the later row', () => {
    const outcome = validate(
      [productRow(2, 'P1'), productRow(3, 'P2')],
      [variantRow(2, 'P1', 'SAME'), variantRow(3, 'P2', 'SAME')],
    );
    expect(locations(outcome)).toEqual([
      { code: IMPORT_DETAIL_CODES.DUPLICATE_ITEM, sheet: IMPORT_SHEETS.VARIANTS, cell: 'B3' },
    ]);
  });

  it('reports an explicit slug used by two products at the later row', () => {
    const outcome = validate(
      [productRow(2, 'P1', { slug: 'same-slug' }), productRow(3, 'P2', { slug: 'same-slug' })],
      [variantRow(2, 'P1', 'A-1'), variantRow(3, 'P2', 'B-1')],
    );
    expect(locations(outcome)).toEqual([
      { code: IMPORT_DETAIL_CODES.DUPLICATE_ITEM, sheet: IMPORT_SHEETS.PRODUCTS, cell: 'C3' },
    ]);
  });

  it('reports an image whose variantSku is not a variant of its product', () => {
    const outcome = validate(
      [productRow(2, 'P1')],
      [variantRow(2, 'P1', 'A-1')],
      [imageRow(2, 'P1', 'https://img.example.com/a.jpg', { variantSku: 'NOT-HERE' })],
    );
    expect(locations(outcome)).toEqual([
      { code: IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND, sheet: IMPORT_SHEETS.IMAGES, cell: 'E2' },
    ]);
  });
});
