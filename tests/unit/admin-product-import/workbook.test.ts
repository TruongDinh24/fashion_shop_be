import { describe, expect, it } from 'vitest';
import {
  IMPORT_DETAIL_CODES,
  IMPORT_LIMITS,
  IMPORT_SHEETS,
} from '../../../src/constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { AppError } from '../../../src/lib/errors/app-error.js';
import { readWorkbook } from '../../../src/modules/admin-product-import/admin-product-import.workbook.js';
import type { RawWorkbook } from '../../../src/modules/admin-product-import/admin-product-import.types.js';
import {
  buildXlsx,
  IMPORT_FIXTURE,
  manyVariantRows,
  productRows,
  validImportSheets,
  withCell,
} from '../../helpers/xlsx-builder.js';

/** 0-based column indexes of the products sheet. */
const NAME = 1;
const DESCRIPTION = 3;
const BASE_PRICE = 6;
const BASE_PRICE_LETTER = 'G';
const FIRST_DATA_ROW = 1;

async function read(products = productRows()): Promise<RawWorkbook> {
  return readWorkbook(await buildXlsx(validImportSheets({ products })));
}

function cell(workbook: RawWorkbook, rowNumber: number, column: number) {
  const sheet = workbook.sheets.get(IMPORT_SHEETS.PRODUCTS);
  return sheet?.rows.find((row) => row.rowNumber === rowNumber)?.cells.get(column);
}

describe('readWorkbook', () => {
  it('reads every import sheet with its header labels and data rows', async () => {
    const workbook = await read();

    expect([...workbook.sheets.keys()].sort()).toEqual(['images', 'products', 'variants']);
    const products = workbook.sheets.get(IMPORT_SHEETS.PRODUCTS);
    expect(products?.headers.map((header) => header.label)).toEqual(productRows()[0]);
    expect(products?.rows.map((row) => row.rowNumber)).toEqual([2, 3]);
    expect(cell(workbook, 2, 1)).toBe(IMPORT_FIXTURE.KEY_A);
    expect(cell(workbook, 2, BASE_PRICE + 1)).toBe(IMPORT_FIXTURE.BASE_PRICE_A);
    expect(workbook.problems).toEqual([]);
  });

  it('finds sheets whatever the case and surrounding spaces of their names', async () => {
    const sheets = validImportSheets().map((sheet) => ({
      ...sheet,
      name: ` ${sheet.name.toUpperCase()} `,
    }));
    const workbook = await readWorkbook(await buildXlsx(sheets));
    expect(workbook.sheets.has(IMPORT_SHEETS.VARIANTS)).toBe(true);
  });

  it('trims text and treats a blank cell as empty', async () => {
    const products = withCell(
      withCell(productRows(), FIRST_DATA_ROW, NAME, '  Tên có khoảng trắng  '),
      FIRST_DATA_ROW,
      DESCRIPTION,
      '   ',
    );
    const workbook = await read(products);
    expect(cell(workbook, 2, NAME + 1)).toBe('Tên có khoảng trắng');
    expect(cell(workbook, 2, DESCRIPTION + 1)).toBeUndefined();
  });

  it('turns rich text and hyperlinks into plain strings', async () => {
    const products = withCell(
      withCell(productRows(), FIRST_DATA_ROW, NAME, {
        richText: [{ text: 'Giày ' }, { text: 'đậm', font: { bold: true } }],
      }),
      FIRST_DATA_ROW,
      DESCRIPTION,
      { text: 'Xem thêm', hyperlink: 'https://example.com' },
    );
    const workbook = await read(products);
    expect(cell(workbook, 2, NAME + 1)).toBe('Giày đậm');
    expect(cell(workbook, 2, DESCRIPTION + 1)).toBe('Xem thêm');
  });

  it.each([
    ['a formula', { formula: '1000*2', result: 2000 }, IMPORT_DETAIL_CODES.INVALID_CELL_FORMULA],
    ['a decimal number', 1500.5, IMPORT_DETAIL_CODES.INVALID_CELL_NUMBER],
    ['a date', new Date(Date.UTC(2026, 0, 2)), IMPORT_DETAIL_CODES.INVALID_CELL_DATE],
    ['an error value', { error: '#DIV/0!' as const }, IMPORT_DETAIL_CODES.INVALID_CELL_ERROR],
  ])('reports %s as a problem at its cell and drops the value', async (_label, value, code) => {
    const workbook = await read(withCell(productRows(), FIRST_DATA_ROW, BASE_PRICE, value));

    expect(cell(workbook, 2, BASE_PRICE + 1)).toBeUndefined();
    expect(workbook.problems).toEqual([
      expect.objectContaining({
        code,
        location: { sheet: IMPORT_SHEETS.PRODUCTS, row: 2, column: BASE_PRICE_LETTER },
      }),
    ]);
  });

  it('rejects a sheet with more data rows than allowed (422 IMPORT_TOO_MANY_ROWS)', async () => {
    const buffer = await buildXlsx(
      validImportSheets({
        variants: manyVariantRows(IMPORT_FIXTURE.KEY_A, IMPORT_LIMITS.MAX_VARIANT_ROWS + 1),
      }),
    );
    await expect(readWorkbook(buffer)).rejects.toBeInstanceOf(AppError);
    await expect(readWorkbook(buffer)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNPROCESSABLE_ENTITY,
      code: ERROR_CODES.IMPORT_TOO_MANY_ROWS,
    });
  });

  it('accepts exactly the maximum number of rows', async () => {
    const buffer = await buildXlsx(
      validImportSheets({
        variants: manyVariantRows(IMPORT_FIXTURE.KEY_A, IMPORT_LIMITS.MAX_VARIANT_ROWS),
      }),
    );
    const workbook = await readWorkbook(buffer);
    expect(workbook.sheets.get(IMPORT_SHEETS.VARIANTS)?.rows).toHaveLength(
      IMPORT_LIMITS.MAX_VARIANT_ROWS,
    );
  });

  it('leaves out a missing optional sheet', async () => {
    const workbook = await readWorkbook(await buildXlsx(validImportSheets({ images: null })));
    expect(workbook.sheets.has(IMPORT_SHEETS.IMAGES)).toBe(false);
  });
});
