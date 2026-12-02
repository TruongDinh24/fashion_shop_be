/** `ImportRow` fixtures for the pure grouping/validation tests (columns follow the template order). */
import {
  IMPORT_COLUMNS,
  IMPORT_SHEETS,
  type ImportSheetName,
} from '../../src/constants/admin-product-import.constants.js';
import { columnLetter } from '../../src/modules/admin-product-import/admin-product-import.columns.js';
import type {
  ImportRow,
  ImportValue,
} from '../../src/modules/admin-product-import/admin-product-import.types.js';
import { BRAND_SLUGS, CATEGORY_SLUGS, COLOR_CODES } from './catalog-fixture-data.js';

/** Every template column of `sheet`, with its letter. */
function templateColumns(sheet: ImportSheetName): Readonly<Record<string, string>> {
  return Object.fromEntries(
    IMPORT_COLUMNS[sheet].map((column, index) => [column.field, columnLetter(index + 1)]),
  );
}

export function importRow(
  sheet: ImportSheetName,
  rowNumber: number,
  values: Readonly<Record<string, ImportValue>>,
): ImportRow {
  return { sheet, rowNumber, values, columns: templateColumns(sheet) };
}

/** `row` without the value of `field` (a blank cell). */
export function omitField(row: ImportRow, field: string): ImportRow {
  return {
    ...row,
    values: Object.fromEntries(Object.entries(row.values).filter(([name]) => name !== field)),
  };
}

export function productRow(
  rowNumber: number,
  key: string,
  overrides: Readonly<Record<string, ImportValue>> = {},
): ImportRow {
  return importRow(IMPORT_SHEETS.PRODUCTS, rowNumber, {
    key,
    name: `Sản phẩm ${key}`,
    gender: 'men',
    basePrice: 100_000,
    brand: BRAND_SLUGS.AEROFLEX,
    category: CATEGORY_SLUGS.RUNNING_SHOES,
    ...overrides,
  });
}

export function variantRow(
  rowNumber: number,
  productKey: string,
  sku: string,
  overrides: Readonly<Record<string, ImportValue>> = {},
): ImportRow {
  return importRow(IMPORT_SHEETS.VARIANTS, rowNumber, {
    productKey,
    sku,
    size: `S-${sku}`,
    color: COLOR_CODES.BLACK,
    ...overrides,
  });
}

export function imageRow(
  rowNumber: number,
  productKey: string,
  url: string,
  overrides: Readonly<Record<string, ImportValue>> = {},
): ImportRow {
  return importRow(IMPORT_SHEETS.IMAGES, rowNumber, { productKey, url, ...overrides });
}
