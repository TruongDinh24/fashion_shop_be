import { describe, expect, it } from 'vitest';
import {
  IMPORT_DETAIL_CODES,
  IMPORT_SHEETS,
} from '../../../src/constants/admin-product-import.constants.js';
import {
  groupRows,
  toProductBody,
} from '../../../src/modules/admin-product-import/admin-product-import.grouping.js';
import { imageRow, omitField, productRow, variantRow } from '../../helpers/import-rows.js';

describe('groupRows', () => {
  it('attaches variant and image rows to their product, in file order', () => {
    const { candidates, problems } = groupRows(
      [productRow(2, 'P1'), productRow(3, 'P2')],
      [variantRow(2, 'P2', 'B-1'), variantRow(3, 'P1', 'A-1'), variantRow(4, 'P1', 'A-2')],
      [imageRow(2, 'P1', 'https://img.example.com/a.jpg')],
    );

    expect(problems).toEqual([]);
    expect(candidates.map((candidate) => candidate.key)).toEqual(['P1', 'P2']);
    expect(candidates[0]?.variants.map((row) => row.rowNumber)).toEqual([3, 4]);
    expect(candidates[0]?.images).toHaveLength(1);
    expect(candidates[1]?.variants.map((row) => row.values.sku)).toEqual(['B-1']);
  });

  it('reports a duplicate key at the later row and keeps the first product', () => {
    const { candidates, problems } = groupRows(
      [productRow(2, 'P1'), productRow(5, 'P1')],
      [variantRow(2, 'P1', 'A-1')],
      [],
    );
    expect(candidates.map((candidate) => candidate.row.rowNumber)).toEqual([2]);
    expect(problems).toEqual([
      expect.objectContaining({
        code: IMPORT_DETAIL_CODES.DUPLICATE_ITEM,
        location: { sheet: IMPORT_SHEETS.PRODUCTS, row: 5, column: 'A', key: 'P1' },
      }),
    ]);
  });

  it('reports a product row without a key', () => {
    const { problems } = groupRows([omitField(productRow(2, 'P1'), 'key')], [], []);
    expect(problems).toEqual([
      expect.objectContaining({
        code: IMPORT_DETAIL_CODES.REQUIRED,
        location: { sheet: IMPORT_SHEETS.PRODUCTS, row: 2, column: 'A' },
      }),
    ]);
  });

  it('reports variant and image rows whose productKey matches no product', () => {
    const { problems } = groupRows(
      [productRow(2, 'P1')],
      [variantRow(2, 'P1', 'A-1'), variantRow(3, 'NOPE', 'X-1')],
      [imageRow(2, 'GHOST', 'https://img.example.com/x.jpg')],
    );
    expect(problems).toEqual([
      expect.objectContaining({
        code: IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND,
        location: { sheet: IMPORT_SHEETS.VARIANTS, row: 3, column: 'A', key: 'NOPE' },
      }),
      expect.objectContaining({
        code: IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND,
        location: { sheet: IMPORT_SHEETS.IMAGES, row: 2, column: 'A', key: 'GHOST' },
      }),
    ]);
  });

  it('reports a variant row without a productKey', () => {
    const { problems } = groupRows(
      [productRow(2, 'P1')],
      [variantRow(2, 'P1', 'A-1'), omitField(variantRow(3, 'P1', 'A-2'), 'productKey')],
      [],
    );
    expect(problems).toEqual([
      expect.objectContaining({
        code: IMPORT_DETAIL_CODES.REQUIRED,
        location: { sheet: IMPORT_SHEETS.VARIANTS, row: 3, column: 'A' },
      }),
    ]);
  });

  it('reports a product without any variant row', () => {
    const { candidates, problems } = groupRows([productRow(2, 'P1')], [], []);
    expect(candidates).toEqual([]);
    expect(problems).toEqual([
      expect.objectContaining({
        code: IMPORT_DETAIL_CODES.VARIANTS_REQUIRED,
        location: { sheet: IMPORT_SHEETS.PRODUCTS, row: 2, column: 'A', key: 'P1' },
      }),
    ]);
  });
});

describe('toProductBody', () => {
  it('builds a product body without the join keys, leaving absent fields out', () => {
    const { candidates } = groupRows(
      [productRow(2, 'P1', { sports: ['chay-bo'] })],
      [variantRow(2, 'P1', 'A-1', { price: 5 })],
      [imageRow(2, 'P1', 'https://img.example.com/a.jpg', { position: 1 })],
    );
    const candidate = candidates[0];
    if (candidate === undefined) {
      throw new Error('expected a candidate');
    }

    const body = toProductBody(candidate);
    expect(body).not.toHaveProperty('key');
    expect(body).not.toHaveProperty('slug');
    expect(body).toMatchObject({
      sports: ['chay-bo'],
      variants: [{ sku: 'A-1', price: 5 }],
      images: [{ url: 'https://img.example.com/a.jpg', position: 1 }],
    });
    expect(body.variants[0]).not.toHaveProperty('productKey');
  });
});
