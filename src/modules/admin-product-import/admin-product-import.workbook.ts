/**
 * Reads the import sheets of an .xlsx with exceljs into plain rows. Only call it on a buffer
 * that passed `assertSafeXlsxContainer`. Every cell is normalized here:
 * - formula -> problem (the cached result is never trusted);
 * - date, error value, decimal or unsafe number -> problem;
 * - rich text / hyperlink -> its plain text; text is trimmed and a blank cell is empty.
 */
import ExcelJS from 'exceljs';
import {
  HEADER_ROW_NUMBER,
  IMPORT_CONTEXT_KEYS,
  IMPORT_DETAIL_CODES,
  IMPORT_MESSAGES,
  IMPORT_SHEETS,
  SHEET_ROW_LIMITS,
  type ImportSheetName,
} from '../../constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import {
  UnprocessableEntityError,
  UnsupportedMediaTypeError,
} from '../../lib/errors/http-errors.js';
import { columnLetter } from './admin-product-import.columns.js';
import type {
  CellProblem,
  CellScalar,
  RawHeader,
  RawRow,
  RawSheet,
  RawWorkbook,
} from './admin-product-import.types.js';

const IMPORT_SHEET_NAMES: readonly ImportSheetName[] = [
  IMPORT_SHEETS.PRODUCTS,
  IMPORT_SHEETS.VARIANTS,
  IMPORT_SHEETS.IMAGES,
];

interface CellIssue {
  readonly code: string;
  readonly message: string;
}

type NormalizedCell = { readonly value?: CellScalar } | { readonly issue: CellIssue };

const EMPTY: NormalizedCell = Object.freeze({});

const CELL_ISSUES: Readonly<Partial<Record<ExcelJS.ValueType, CellIssue>>> = Object.freeze({
  [ExcelJS.ValueType.Formula]: {
    code: IMPORT_DETAIL_CODES.INVALID_CELL_FORMULA,
    message: IMPORT_MESSAGES.CELL_FORMULA,
  },
  [ExcelJS.ValueType.Date]: {
    code: IMPORT_DETAIL_CODES.INVALID_CELL_DATE,
    message: IMPORT_MESSAGES.CELL_DATE,
  },
  [ExcelJS.ValueType.Error]: {
    code: IMPORT_DETAIL_CODES.INVALID_CELL_ERROR,
    message: IMPORT_MESSAGES.CELL_ERROR,
  },
});

const NUMBER_ISSUE: CellIssue = Object.freeze({
  code: IMPORT_DETAIL_CODES.INVALID_CELL_NUMBER,
  message: IMPORT_MESSAGES.CELL_NUMBER,
});

const TYPE_ISSUE: CellIssue = Object.freeze({
  code: IMPORT_DETAIL_CODES.INVALID_CELL_TYPE,
  message: IMPORT_MESSAGES.CELL_TYPE,
});

function fromText(text: string): NormalizedCell {
  const trimmed = text.trim();
  return trimmed === '' ? EMPTY : { value: trimmed };
}

/** The value of one cell, or why it cannot be used. */
export function normalizeCell(cell: ExcelJS.Cell): NormalizedCell {
  const issue = CELL_ISSUES[cell.type];
  if (issue !== undefined) {
    return { issue };
  }
  const { value } = cell;
  switch (cell.type) {
    case ExcelJS.ValueType.Null:
    case ExcelJS.ValueType.Merge:
      return EMPTY;
    case ExcelJS.ValueType.Number:
      return typeof value === 'number' && Number.isSafeInteger(value)
        ? { value }
        : { issue: NUMBER_ISSUE };
    case ExcelJS.ValueType.Boolean:
      return typeof value === 'boolean' ? { value } : { issue: TYPE_ISSUE };
    case ExcelJS.ValueType.String:
    case ExcelJS.ValueType.SharedString:
    case ExcelJS.ValueType.RichText:
    case ExcelJS.ValueType.Hyperlink:
      return fromText(cell.text);
    default:
      return { issue: TYPE_ISSUE };
  }
}

function invalidFile(cause: Error | undefined): Error {
  return new UnsupportedMediaTypeError({
    code: ERROR_CODES.IMPORT_INVALID_FILE,
    message: IMPORT_MESSAGES.INVALID_FILE,
    ...(cause === undefined ? {} : { cause }),
  });
}

function findWorksheet(
  workbook: ExcelJS.Workbook,
  name: ImportSheetName,
): ExcelJS.Worksheet | undefined {
  return workbook.worksheets.find((sheet) => sheet.name.trim().toLowerCase() === name);
}

function assertRowLimit(sheet: ExcelJS.Worksheet, name: ImportSheetName): void {
  const limit = SHEET_ROW_LIMITS[name];
  if (sheet.actualRowCount - HEADER_ROW_NUMBER > limit) {
    throw new UnprocessableEntityError({
      code: ERROR_CODES.IMPORT_TOO_MANY_ROWS,
      message: IMPORT_MESSAGES.TOO_MANY_ROWS,
      details: [
        {
          path: name,
          message: IMPORT_MESSAGES.TOO_MANY_ROWS,
          context: { [IMPORT_CONTEXT_KEYS.SHEET]: name, [IMPORT_CONTEXT_KEYS.LIMIT]: limit },
        },
      ],
    });
  }
}

interface SheetReader {
  readonly name: ImportSheetName;
  readonly problems: CellProblem[];
}

/** Normalized non-empty cells of `row`; unreadable cells are recorded as problems. */
function readCells(reader: SheetReader, row: ExcelJS.Row): ReadonlyMap<number, CellScalar> {
  const cells = new Map<number, CellScalar>();
  row.eachCell((cell, column) => {
    const normalized = normalizeCell(cell);
    if ('issue' in normalized) {
      reader.problems.push({
        location: { sheet: reader.name, row: row.number, column: columnLetter(column) },
        ...normalized.issue,
      });
    } else if (normalized.value !== undefined) {
      cells.set(column, normalized.value);
    }
  });
  return cells;
}

function readSheet(reader: SheetReader, sheet: ExcelJS.Worksheet): RawSheet {
  assertRowLimit(sheet, reader.name);
  const headers: RawHeader[] = [];
  const rows: RawRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    const cells = readCells(reader, row);
    if (rowNumber === HEADER_ROW_NUMBER) {
      cells.forEach((value, column) => headers.push({ column, label: String(value) }));
    } else if (cells.size > 0) {
      rows.push({ rowNumber, cells });
    }
  });
  return { name: reader.name, headers, rows };
}

/**
 * Load the workbook and read the products/variants/images sheets (a missing sheet is left
 * out; the column check reports it).
 * @throws UnsupportedMediaTypeError (415 IMPORT_INVALID_FILE) when exceljs cannot read it
 * @throws UnprocessableEntityError (422 IMPORT_TOO_MANY_ROWS) when a sheet is over its cap
 */
export async function readWorkbook(buffer: Buffer): Promise<RawWorkbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(new Uint8Array(buffer).buffer);
  } catch (error) {
    throw invalidFile(error instanceof Error ? error : undefined);
  }

  const problems: CellProblem[] = [];
  const sheets = new Map<ImportSheetName, RawSheet>();
  for (const name of IMPORT_SHEET_NAMES) {
    const sheet = findWorksheet(workbook, name);
    if (sheet !== undefined) {
      sheets.set(name, readSheet({ name, problems }, sheet));
    }
  }
  return { sheets, problems };
}
