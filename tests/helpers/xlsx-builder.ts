/**
 * In-memory .xlsx workbooks for the product import tests, written with exceljs.
 * `validImportSheets()` is a correct two-product file; tests change single cells or sheets.
 */
import ExcelJS from 'exceljs';
import { IMPORT_SHEETS } from '../../src/constants/admin-product-import.constants.js';
import { BRAND_SLUGS, CATEGORY_SLUGS, COLOR_CODES, SPORT_SLUGS } from './catalog-fixture-data.js';

export type CellInput = ExcelJS.CellValue;
export type RowInput = readonly CellInput[];

export interface SheetSpec {
  readonly name: string;
  /** Row 1 is the header row. */
  readonly rows: readonly RowInput[];
}

/** Serialize the sheets into an .xlsx buffer. */
export async function buildXlsx(sheets: readonly SheetSpec[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  for (const spec of sheets) {
    const sheet = workbook.addWorksheet(spec.name);
    spec.rows.forEach((row, index) => {
      row.forEach((value, column) => {
        if (value !== null && value !== undefined) {
          sheet.getCell(index + 1, column + 1).value = value;
        }
      });
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export const IMPORT_FIXTURE = Object.freeze({
  KEY_A: 'P1',
  KEY_B: 'P2',
  NAME_A: 'Giày chạy bộ Nhập 1',
  NAME_B: 'Áo thun Nhập 2',
  SLUG_B: 'ao-thun-nhap-2',
  SKU_A1: 'IMP-1-42-BLK',
  SKU_A2: 'IMP-1-43-WHT',
  SKU_B1: 'IMP-2-M-BLK',
  BASE_PRICE_A: 1_200_000,
  BASE_PRICE_B: 350_000,
  PRICE_A2: 1_300_000,
  IMAGE_A: 'https://img.example.com/imp-1.jpg',
  IMAGE_A2: 'products/imp-1/2.jpg',
} as const);

export const PRODUCT_HEADERS: RowInput = [
  'key',
  'name',
  'slug',
  'description',
  'gender',
  'status',
  'basePrice',
  'brand',
  'category',
  'sports',
];
export const VARIANT_HEADERS: RowInput = [
  'productKey',
  'sku',
  'size',
  'color',
  'price',
  'stockQuantity',
];
export const IMAGE_HEADERS: RowInput = ['productKey', 'url', 'alt', 'position', 'variantSku'];

export function productRows(): RowInput[] {
  return [
    PRODUCT_HEADERS,
    [
      IMPORT_FIXTURE.KEY_A,
      IMPORT_FIXTURE.NAME_A,
      null,
      'Mô tả 1',
      'men',
      'active',
      IMPORT_FIXTURE.BASE_PRICE_A,
      BRAND_SLUGS.AEROFLEX,
      CATEGORY_SLUGS.RUNNING_SHOES,
      `${SPORT_SLUGS.RUNNING}, ${SPORT_SLUGS.FOOTBALL}`,
    ],
    [
      IMPORT_FIXTURE.KEY_B,
      IMPORT_FIXTURE.NAME_B,
      IMPORT_FIXTURE.SLUG_B,
      null,
      'unisex',
      null,
      IMPORT_FIXTURE.BASE_PRICE_B,
      BRAND_SLUGS.STRIDEX,
      CATEGORY_SLUGS.APPAREL,
      null,
    ],
  ];
}

export function variantRows(): RowInput[] {
  return [
    VARIANT_HEADERS,
    [IMPORT_FIXTURE.KEY_A, IMPORT_FIXTURE.SKU_A1, 42, COLOR_CODES.BLACK, null, 5],
    [
      IMPORT_FIXTURE.KEY_A,
      IMPORT_FIXTURE.SKU_A2,
      '43',
      COLOR_CODES.WHITE,
      IMPORT_FIXTURE.PRICE_A2,
      null,
    ],
    [IMPORT_FIXTURE.KEY_B, IMPORT_FIXTURE.SKU_B1, 'M', COLOR_CODES.BLACK, null, 7],
  ];
}

export function imageRows(): RowInput[] {
  return [
    IMAGE_HEADERS,
    [IMPORT_FIXTURE.KEY_A, IMPORT_FIXTURE.IMAGE_A, 'Mặt trước', 0, null],
    [IMPORT_FIXTURE.KEY_A, IMPORT_FIXTURE.IMAGE_A2, null, 1, IMPORT_FIXTURE.SKU_A2],
  ];
}

export interface ImportSheetsOverrides {
  readonly products?: readonly RowInput[];
  readonly variants?: readonly RowInput[];
  /** `null` leaves the optional images sheet out. */
  readonly images?: readonly RowInput[] | null;
}

/** The sheets of a valid two-product import, with optional replacements. */
export function validImportSheets(overrides: ImportSheetsOverrides = {}): SheetSpec[] {
  const images = overrides.images === undefined ? imageRows() : overrides.images;
  return [
    { name: IMPORT_SHEETS.PRODUCTS, rows: overrides.products ?? productRows() },
    { name: IMPORT_SHEETS.VARIANTS, rows: overrides.variants ?? variantRows() },
    ...(images === null ? [] : [{ name: IMPORT_SHEETS.IMAGES, rows: images }]),
  ];
}

/** Replace one cell (0-based row incl. header, 0-based column) without mutating `rows`. */
export function withCell(
  rows: readonly RowInput[],
  rowIndex: number,
  column: number,
  value: CellInput,
): RowInput[] {
  return rows.map((row, index) =>
    index === rowIndex ? row.map((cell, col) => (col === column ? value : cell)) : row,
  );
}

/** `count` variant rows of product `key` (for the row caps). */
export function manyVariantRows(key: string, count: number): RowInput[] {
  return [
    VARIANT_HEADERS,
    ...Array.from({ length: count }, (_, index): RowInput => [
      key,
      `BULK-${index}`,
      `S${index}`,
      COLOR_CODES.BLACK,
      null,
      1,
    ]),
  ];
}
