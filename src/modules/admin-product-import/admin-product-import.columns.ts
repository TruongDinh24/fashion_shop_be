/** Header matching, cell references and the conversion of cells into product-body values. */
import {
  CELL_REFERENCE,
  COLUMN_KINDS,
  HEADER_ROW_NUMBER,
  IMPORT_COLUMNS,
  IMPORT_CONTEXT_KEYS,
  IMPORT_DETAIL_CODES,
  IMPORT_MESSAGES,
  IMPORT_SHEETS,
  INTEGER_TEXT_PATTERN,
  LIST_SEPARATOR,
  REQUIRED_SHEETS,
  type ColumnKind,
  type ImportColumn,
  type ImportSheetName,
} from '../../constants/admin-product-import.constants.js';
import { ISSUE_PATH_SEPARATOR } from '../../constants/app.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import type {
  CellLocation,
  CellScalar,
  ImportRow,
  ImportValue,
  ImportWarning,
  MappedSheet,
  RawSheet,
} from './admin-product-import.types.js';

/** 1 -> `A`, 27 -> `AA`. */
export function columnLetter(column: number): string {
  let letters = '';
  let remaining = column;
  while (remaining > 0) {
    const offset = (remaining - 1) % CELL_REFERENCE.ALPHABET_SIZE;
    letters = String.fromCharCode(CELL_REFERENCE.FIRST_LETTER_CODE + offset) + letters;
    remaining = Math.floor((remaining - 1) / CELL_REFERENCE.ALPHABET_SIZE);
  }
  return letters;
}

/** `variants!C7`, or `products!4:4` (the whole row) when the column is unknown. */
export function cellPath(location: CellLocation): string {
  const { sheet, row, column } = location;
  const reference =
    column === undefined ? `${row}${CELL_REFERENCE.ROW_RANGE_SEPARATOR}${row}` : `${column}${row}`;
  return `${sheet}${CELL_REFERENCE.SHEET_SEPARATOR}${reference}`;
}

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase();
}

function findColumn(sheet: ImportSheetName, label: string): ImportColumn | undefined {
  const normalized = normalizeLabel(label);
  return IMPORT_COLUMNS[sheet].find((column) => column.field.toLowerCase() === normalized);
}

function toText(value: CellScalar): CellScalar {
  return typeof value === 'number' ? String(value) : value;
}

/** Convert a cell for its column. Anything unexpected is kept as is for the schema to reject. */
function convert(kind: ColumnKind, value: CellScalar): ImportValue | undefined {
  switch (kind) {
    case COLUMN_KINDS.TEXT:
      return toText(value);
    case COLUMN_KINDS.INTEGER:
      return typeof value === 'string' && INTEGER_TEXT_PATTERN.test(value) ? Number(value) : value;
    case COLUMN_KINDS.LIST: {
      if (typeof value === 'boolean') {
        return value;
      }
      const items = String(value)
        .split(LIST_SEPARATOR)
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      return items.length === 0 ? undefined : items;
    }
  }
}

interface BoundColumn {
  readonly column: number;
  readonly letter: string;
  readonly definition: ImportColumn;
}

function bindColumns(sheet: RawSheet): {
  readonly bound: readonly BoundColumn[];
  readonly warnings: readonly ImportWarning[];
} {
  const bound: BoundColumn[] = [];
  const warnings: ImportWarning[] = [];
  for (const header of sheet.headers) {
    const location = {
      sheet: sheet.name,
      row: HEADER_ROW_NUMBER,
      column: columnLetter(header.column),
    };
    const definition = findColumn(sheet.name, header.label);
    if (definition === undefined) {
      warnings.push({ path: cellPath(location), message: IMPORT_MESSAGES.UNKNOWN_COLUMN });
    } else if (bound.some((entry) => entry.definition.field === definition.field)) {
      warnings.push({ path: cellPath(location), message: IMPORT_MESSAGES.DUPLICATE_COLUMN });
    } else {
      bound.push({ column: header.column, letter: location.column, definition });
    }
  }
  return { bound, warnings };
}

/** Rows of `sheet` keyed by field; rows without any known value are skipped. */
export function mapSheet(sheet: RawSheet): MappedSheet {
  const { bound, warnings } = bindColumns(sheet);
  const columns = Object.fromEntries(bound.map((entry) => [entry.definition.field, entry.letter]));
  const rows: ImportRow[] = [];
  for (const raw of sheet.rows) {
    const values = Object.fromEntries(
      bound.flatMap((entry): [string, ImportValue][] => {
        const cell = raw.cells.get(entry.column);
        const value = cell === undefined ? undefined : convert(entry.definition.kind, cell);
        return value === undefined ? [] : [[entry.definition.field, value]];
      }),
    );
    if (Object.keys(values).length > 0) {
      rows.push({ sheet: sheet.name, rowNumber: raw.rowNumber, values, columns });
    }
  }
  return { rows, warnings };
}

function missingDetail(sheet: ImportSheetName, field?: string): ErrorDetail {
  return {
    path: field === undefined ? sheet : [sheet, field].join(ISSUE_PATH_SEPARATOR),
    message: field === undefined ? IMPORT_MESSAGES.MISSING_SHEET : IMPORT_MESSAGES.MISSING_COLUMN,
    code: IMPORT_DETAIL_CODES.REQUIRED,
    context: {
      [IMPORT_CONTEXT_KEYS.SHEET]: sheet,
      ...(field === undefined ? {} : { [IMPORT_CONTEXT_KEYS.COLUMN]: field }),
    },
  };
}

function missingColumns(sheet: RawSheet): readonly ErrorDetail[] {
  const present = new Set(sheet.headers.map((header) => normalizeLabel(header.label)));
  return IMPORT_COLUMNS[sheet.name]
    .filter((column) => column.required && !present.has(column.field.toLowerCase()))
    .map((column) => missingDetail(sheet.name, column.field));
}

/**
 * Every required sheet must exist and every present sheet must have its required headers.
 * @throws UnprocessableEntityError (422 IMPORT_MISSING_COLUMNS) listing everything missing
 */
export function assertRequiredColumns(sheets: ReadonlyMap<ImportSheetName, RawSheet>): void {
  const details = [IMPORT_SHEETS.PRODUCTS, IMPORT_SHEETS.VARIANTS, IMPORT_SHEETS.IMAGES].flatMap(
    (name): readonly ErrorDetail[] => {
      const sheet = sheets.get(name);
      if (sheet === undefined) {
        return REQUIRED_SHEETS.includes(name) ? [missingDetail(name)] : [];
      }
      return missingColumns(sheet);
    },
  );
  if (details.length > 0) {
    throw new UnprocessableEntityError({
      code: ERROR_CODES.IMPORT_MISSING_COLUMNS,
      message: IMPORT_MESSAGES.MISSING_COLUMNS,
      details,
    });
  }
}
