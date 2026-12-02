import { describe, expect, it } from 'vitest';
import {
  IMPORT_SHEETS,
  type ImportSheetName,
} from '../../../src/constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import {
  assertRequiredColumns,
  cellPath,
  columnLetter,
  mapSheet,
} from '../../../src/modules/admin-product-import/admin-product-import.columns.js';
import type {
  CellScalar,
  RawSheet,
} from '../../../src/modules/admin-product-import/admin-product-import.types.js';

function rawSheet(
  name: ImportSheetName,
  labels: readonly string[],
  rows: readonly (readonly (CellScalar | undefined)[])[],
): RawSheet {
  return {
    name,
    headers: labels.map((label, index) => ({ column: index + 1, label })),
    rows: rows.map((cells, index) => ({
      rowNumber: index + 2,
      cells: new Map(
        cells.flatMap((value, column): [number, CellScalar][] =>
          value === undefined ? [] : [[column + 1, value]],
        ),
      ),
    })),
  };
}

const VARIANT_LABELS = ['productKey', 'sku', 'size', 'color', 'price', 'stockQuantity'];

describe('columnLetter', () => {
  it.each([
    [1, 'A'],
    [26, 'Z'],
    [27, 'AA'],
    [52, 'AZ'],
    [703, 'AAA'],
  ])('column %i is %s', (column, letter) => {
    expect(columnLetter(column)).toBe(letter);
  });
});

describe('cellPath', () => {
  it('names a cell, or the whole row when the column is unknown', () => {
    expect(cellPath({ sheet: IMPORT_SHEETS.VARIANTS, row: 7, column: 'C' })).toBe('variants!C7');
    expect(cellPath({ sheet: IMPORT_SHEETS.PRODUCTS, row: 4 })).toBe('products!4:4');
  });
});

describe('mapSheet', () => {
  it('matches headers trimmed and case-insensitively, whatever their order', () => {
    const sheet = rawSheet(
      IMPORT_SHEETS.VARIANTS,
      ['  SKU ', 'ProductKey', 'size', 'COLOR'],
      [['A-1', 'P1', 'M', 'black']],
    );
    const { rows, warnings } = mapSheet(sheet);
    expect(warnings).toEqual([]);
    expect(rows).toEqual([
      {
        sheet: IMPORT_SHEETS.VARIANTS,
        rowNumber: 2,
        values: { sku: 'A-1', productKey: 'P1', size: 'M', color: 'black' },
        columns: { sku: 'A', productKey: 'B', size: 'C', color: 'D' },
      },
    ]);
  });

  it('ignores an unknown column with a warning', () => {
    const sheet = rawSheet(
      IMPORT_SHEETS.VARIANTS,
      [...VARIANT_LABELS, 'note'],
      [['P1', 'A-1', 'M', 'black', undefined, undefined, 'ignored']],
    );
    const { rows, warnings } = mapSheet(sheet);
    expect(rows[0]?.values).not.toHaveProperty('note');
    expect(warnings).toEqual([{ path: 'variants!G1', message: expect.any(String) as string }]);
  });

  it('reads numbers in text columns as text and digit-only text in integer columns as numbers', () => {
    const sheet = rawSheet(IMPORT_SHEETS.VARIANTS, VARIANT_LABELS, [
      [101, 12345, 42, 'black', '250000', 3],
    ]);
    expect(mapSheet(sheet).rows[0]?.values).toEqual({
      productKey: '101',
      sku: '12345',
      size: '42',
      color: 'black',
      price: 250_000,
      stockQuantity: 3,
    });
  });

  it('keeps non-numeric text in an integer column for the schema to reject', () => {
    const sheet = rawSheet(IMPORT_SHEETS.VARIANTS, VARIANT_LABELS, [
      ['P1', 'A-1', 'M', 'black', '12.5'],
    ]);
    expect(mapSheet(sheet).rows[0]?.values.price).toBe('12.5');
  });

  it('splits the sports list on commas and drops blanks', () => {
    const sheet = rawSheet(
      IMPORT_SHEETS.PRODUCTS,
      ['key', 'sports'],
      [['P1', ' chay-bo, ,bong-da ']],
    );
    expect(mapSheet(sheet).rows[0]?.values.sports).toEqual(['chay-bo', 'bong-da']);
  });

  it('skips rows that only have values in unknown columns', () => {
    const sheet = rawSheet(IMPORT_SHEETS.VARIANTS, ['sku', 'note'], [[undefined, 'x']]);
    expect(mapSheet(sheet).rows).toEqual([]);
  });
});

describe('assertRequiredColumns', () => {
  const products = rawSheet(
    IMPORT_SHEETS.PRODUCTS,
    ['key', 'name', 'gender', 'basePrice', 'brand', 'category'],
    [],
  );
  const variants = rawSheet(IMPORT_SHEETS.VARIANTS, VARIANT_LABELS, []);

  it('accepts the required sheets with their required headers', () => {
    expect(() => {
      assertRequiredColumns(
        new Map([
          [IMPORT_SHEETS.PRODUCTS, products],
          [IMPORT_SHEETS.VARIANTS, variants],
        ]),
      );
    }).not.toThrow();
  });

  it('reports a missing sheet and a missing column together (422 IMPORT_MISSING_COLUMNS)', () => {
    const noSku = rawSheet(IMPORT_SHEETS.VARIANTS, ['productKey', 'size', 'color'], []);
    const sheets = new Map([[IMPORT_SHEETS.VARIANTS, noSku]]);
    expect(() => {
      assertRequiredColumns(sheets);
    }).toThrow(
      expect.objectContaining({
        statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
        code: ERROR_CODES.IMPORT_MISSING_COLUMNS,
        details: [
          expect.objectContaining({ path: 'products' }),
          expect.objectContaining({ path: 'variants.sku' }),
        ],
      }) as Error,
    );
  });

  it('requires the key columns of an images sheet when one is present', () => {
    const images = rawSheet(IMPORT_SHEETS.IMAGES, ['productKey'], []);
    const sheets = new Map([
      [IMPORT_SHEETS.PRODUCTS, products],
      [IMPORT_SHEETS.VARIANTS, variants],
      [IMPORT_SHEETS.IMAGES, images],
    ]);
    expect(() => {
      assertRequiredColumns(sheets);
    }).toThrow(
      expect.objectContaining({
        details: [expect.objectContaining({ path: 'images.url' })],
      }) as Error,
    );
  });
});
