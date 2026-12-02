/**
 * Constants of the admin Excel product import (POST /admin/products/import) and of its
 * template (GET /admin/products/import/template).
 */
import {
  DUPLICATE_ITEM_CODE,
  EMPTY_SLUG_CODE,
  REFERENCE_ERROR_CODE,
} from './admin-products.constants.js';

/** Multipart field that carries the workbook. */
export const IMPORT_FIELD_NAME = 'file';

/** Query-string flag: `?dryRun=true` validates everything and writes nothing. */
export const DRY_RUN_PARAM = 'dryRun';
export const DRY_RUN_VALUES = Object.freeze({ TRUE: 'true', FALSE: 'false' } as const);

const KIB = 1024;
const MIB = KIB * KIB;

export const IMPORT_LIMITS = Object.freeze({
  /** 2 MiB: the uploaded (compressed) workbook. */
  MAX_FILE_BYTES: 2 * MIB,
  MAX_FILES: 1,
  /** Text fields that may ride along with the file (none are read). */
  MAX_TEXT_FIELDS: 5,
  /** Data rows (header excluded) of each sheet. */
  MAX_PRODUCTS: 200,
  MAX_VARIANT_ROWS: 2000,
  MAX_IMAGE_ROWS: 2000,
  /** Error details listed in one 422; the rest are counted in a final `details_truncated` entry. */
  MAX_DETAILS: 200,
  /** ZIP container (checked on the central directory BEFORE anything is decompressed). */
  MAX_ZIP_ENTRIES: 200,
  MAX_UNCOMPRESSED_BYTES: 20 * MIB,
  MAX_COMPRESSION_RATIO: 100,
  /** Entries smaller than this are too small to be a bomb; their ratio is not checked. */
  RATIO_CHECK_MIN_BYTES: MIB,
  /** Upper bound of each statement of the import transaction. */
  STATEMENT_TIMEOUT_MS: 30_000,
} as const);

/**
 * Content types accepted on the multipart part. Browsers and curl often send
 * `application/octet-stream` for .xlsx; the real format is verified on the content.
 */
export const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLSX_MIME_TYPES = Object.freeze([XLSX_MIME_TYPE, 'application/octet-stream'] as const);

/** `PK\x03\x04`: local file header of a ZIP archive (every .xlsx is one). */
export const ZIP_SIGNATURE = Object.freeze([0x50, 0x4b, 0x03, 0x04] as const);

/** Parts every SpreadsheetML package has (a .docx or a random ZIP lacks the second one). */
export const REQUIRED_ZIP_ENTRIES = Object.freeze([
  '[Content_Types].xml',
  'xl/workbook.xml',
] as const);

/** Worksheet names (matched trimmed and case-insensitively). */
export const IMPORT_SHEETS = Object.freeze({
  PRODUCTS: 'products',
  VARIANTS: 'variants',
  IMAGES: 'images',
  /** Template only: the valid brand/category/sport slugs and color codes. */
  REFERENCE: 'reference',
} as const);

export type ImportSheetName = (typeof IMPORT_SHEETS)[Exclude<
  keyof typeof IMPORT_SHEETS,
  'REFERENCE'
>];

/** How a cell value is read: text, whole number, or a comma-separated list of text. */
export const COLUMN_KINDS = Object.freeze({
  TEXT: 'text',
  INTEGER: 'integer',
  LIST: 'list',
} as const);
export type ColumnKind = (typeof COLUMN_KINDS)[keyof typeof COLUMN_KINDS];

export interface ImportColumn {
  /** Header text and the product-body field it fills (they are the same word). */
  readonly field: string;
  readonly kind: ColumnKind;
  /** The header must be present (a blank value is still reported per cell). */
  readonly required: boolean;
}

/** Fields that join the sheets together. */
export const IMPORT_KEY_FIELDS = Object.freeze({
  KEY: 'key',
  PRODUCT_KEY: 'productKey',
  SKU: 'sku',
  SLUG: 'slug',
  SPORTS: 'sports',
  VARIANTS: 'variants',
  IMAGES: 'images',
  VARIANT_SKU: 'variantSku',
} as const);

const text = (field: string, required = false): ImportColumn =>
  Object.freeze({ field, kind: COLUMN_KINDS.TEXT, required });
const integer = (field: string, required = false): ImportColumn =>
  Object.freeze({ field, kind: COLUMN_KINDS.INTEGER, required });

/** Columns of each sheet, in template order. Unknown columns are ignored with a warning. */
export const IMPORT_COLUMNS: Readonly<Record<ImportSheetName, readonly ImportColumn[]>> =
  Object.freeze({
    products: Object.freeze([
      text(IMPORT_KEY_FIELDS.KEY, true),
      text('name', true),
      text(IMPORT_KEY_FIELDS.SLUG),
      text('description'),
      text('gender', true),
      text('status'),
      integer('basePrice', true),
      text('brand', true),
      text('category', true),
      Object.freeze({ field: IMPORT_KEY_FIELDS.SPORTS, kind: COLUMN_KINDS.LIST, required: false }),
    ]),
    variants: Object.freeze([
      text(IMPORT_KEY_FIELDS.PRODUCT_KEY, true),
      text(IMPORT_KEY_FIELDS.SKU, true),
      text('size', true),
      text('color', true),
      integer('price'),
      integer('stockQuantity'),
    ]),
    images: Object.freeze([
      text(IMPORT_KEY_FIELDS.PRODUCT_KEY, true),
      text('url', true),
      text('alt'),
      integer('position'),
      text(IMPORT_KEY_FIELDS.VARIANT_SKU),
    ]),
  });

/** Sheets that must exist; `images` is optional. */
export const REQUIRED_SHEETS: readonly ImportSheetName[] = Object.freeze([
  IMPORT_SHEETS.PRODUCTS,
  IMPORT_SHEETS.VARIANTS,
]);

/** Data-row cap of each sheet. */
export const SHEET_ROW_LIMITS: Readonly<Record<ImportSheetName, number>> = Object.freeze({
  products: IMPORT_LIMITS.MAX_PRODUCTS,
  variants: IMPORT_LIMITS.MAX_VARIANT_ROWS,
  images: IMPORT_LIMITS.MAX_IMAGE_ROWS,
});

/** Row 1 holds the headers, data starts on row 2. */
export const HEADER_ROW_NUMBER = 1;
export const FIRST_DATA_ROW_NUMBER = HEADER_ROW_NUMBER + 1;

/** Separator of list cells (`sports`). */
export const LIST_SEPARATOR = ',';

/** A text cell that holds a whole number is accepted in an integer column. */
export const INTEGER_TEXT_PATTERN = /^\d+$/;

/** Excel cell references: `variants!C7`, or `products!7:7` when the column is absent. */
export const CELL_REFERENCE = Object.freeze({
  SHEET_SEPARATOR: '!',
  ROW_RANGE_SEPARATOR: ':',
  ALPHABET_SIZE: 26,
  FIRST_LETTER_CODE: 65,
} as const);

/** `ErrorDetail.code` values of the import. */
export const IMPORT_DETAIL_CODES = Object.freeze({
  REQUIRED: 'required',
  DUPLICATE_ITEM: DUPLICATE_ITEM_CODE,
  REFERENCE_NOT_FOUND: REFERENCE_ERROR_CODE,
  SLUG_NOT_DERIVABLE: EMPTY_SLUG_CODE,
  VARIANTS_REQUIRED: 'variants_required',
  INVALID_CELL_FORMULA: 'invalid_cell_formula',
  INVALID_CELL_DATE: 'invalid_cell_date',
  INVALID_CELL_NUMBER: 'invalid_cell_number',
  INVALID_CELL_ERROR: 'invalid_cell_error',
  INVALID_CELL_TYPE: 'invalid_cell_type',
  ALREADY_EXISTS: 'already_exists',
  DETAILS_TRUNCATED: 'details_truncated',
} as const);

/** Path of the final `details_truncated` entry (it is about the whole file, not one cell). */
export const SUMMARY_DETAIL_PATH = '';

/** Bounds every statement of the import transaction (SET LOCAL takes no bind parameter). */
export const IMPORT_SQL = Object.freeze({
  STATEMENT_TIMEOUT: `SET LOCAL statement_timeout = ${String(IMPORT_LIMITS.STATEMENT_TIMEOUT_MS)}`,
} as const);

/** Keys of `ErrorDetail.context`. */
export const IMPORT_CONTEXT_KEYS = Object.freeze({
  SHEET: 'sheet',
  ROW: 'row',
  COLUMN: 'column',
  KEY: 'key',
  TOTAL: 'total',
  SHOWN: 'shown',
  LIMIT: 'limit',
} as const);

export const IMPORT_MESSAGES = Object.freeze({
  FILE_REQUIRED: 'Send one .xlsx workbook as multipart/form-data in the "file" field',
  UNEXPECTED_FILE: 'Send exactly one file, in the "file" field',
  TOO_LARGE: 'The workbook is larger than the allowed size',
  INVALID_FILE: 'The file is not a valid .xlsx workbook',
  UNSAFE_ARCHIVE: 'The workbook archive is too large or too compressed to be read safely',
  TOO_MANY_ROWS: 'A sheet has more rows than one import accepts',
  MISSING_COLUMNS: 'A required sheet or column is missing',
  MISSING_SHEET: 'Required sheet is missing',
  MISSING_COLUMN: 'Required column is missing',
  VALIDATION_FAILED: 'The workbook contains invalid data; nothing was imported',
  CONFLICT: 'Some skus or slugs already exist; nothing was imported',
  REQUIRED: 'A value is required',
  NO_PRODUCTS: 'The products sheet has no data row',
  DUPLICATE_KEY: 'This product key is used by another row',
  UNKNOWN_PRODUCT_KEY: 'No product row has this key',
  VARIANTS_REQUIRED: 'A product needs at least one variant row',
  DUPLICATE_SKU: 'This sku is used by another row of the file',
  DUPLICATE_SLUG: 'This slug is used by another product of the file',
  SKU_EXISTS: 'This sku already exists',
  SLUG_EXISTS: 'This slug is already used by a product',
  CELL_FORMULA: 'Formulas are not accepted; type the value',
  CELL_DATE: 'Dates are not accepted in this file',
  CELL_NUMBER: 'Only whole numbers are accepted',
  CELL_ERROR: 'The cell contains an error value',
  CELL_TYPE: 'The cell type is not supported',
  DETAILS_TRUNCATED: 'More problems were found than are listed',
  UNKNOWN_COLUMN: 'Unknown column ignored',
  DUPLICATE_COLUMN: 'Duplicate column ignored',
} as const);

/** Template download. */
export const TEMPLATE_FILE_NAME = 'product-import-template.xlsx';

/** Example row of the template, used where the catalog has no entity to show. */
export const TEMPLATE_EXAMPLE = Object.freeze({
  KEY: 'P1',
  NAME: 'Giày chạy bộ mẫu',
  DESCRIPTION: 'Mô tả sản phẩm',
  GENDER: 'unisex',
  BASE_PRICE: 1_500_000,
  BRAND: 'brand-slug',
  CATEGORY: 'category-slug',
  SPORT: 'sport-slug',
  SKU: 'P1-42-BLACK',
  SIZE: '42',
  COLOR: 'black',
  STOCK_QUANTITY: 10,
  IMAGE_URL: 'https://example.com/p1.jpg',
  IMAGE_ALT: 'Mặt trước',
  IMAGE_POSITION: 0,
} as const);

/** Header row of the `reference` sheet of the template. */
export const TEMPLATE_REFERENCE_HEADERS = Object.freeze([
  'brand',
  'category',
  'sport',
  'color',
] as const);

/** Column width of the template sheets (characters). */
export const TEMPLATE_COLUMN_WIDTH = 18;
