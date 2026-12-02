/**
 * Pure: joins the product, variant and image rows by product key into candidate products and
 * reports what the join itself can see (missing/duplicate keys, orphan rows, no variant).
 */
import {
  IMPORT_DETAIL_CODES,
  IMPORT_KEY_FIELDS,
  IMPORT_MESSAGES,
} from '../../constants/admin-product-import.constants.js';
import type {
  CandidateProduct,
  CellLocation,
  CellProblem,
  GroupingResult,
  ImportRow,
  ImportValue,
} from './admin-product-import.types.js';

/** Field values of one variant or image row, without its join key. */
export type FieldValues = Readonly<Record<string, ImportValue>>;

/** What a candidate looks like as a POST /admin/products body (before the schema runs). */
export interface ProductBodyDraft {
  readonly [field: string]: ImportValue | readonly FieldValues[] | undefined;
  readonly variants: readonly FieldValues[];
  readonly images?: readonly FieldValues[];
}

/** Location of `field` in `row`; the column is left out when the sheet has no such header. */
export function rowLocation(row: ImportRow, field: string, key?: string): CellLocation {
  const column = row.columns[field];
  return {
    sheet: row.sheet,
    row: row.rowNumber,
    ...(column === undefined ? {} : { column }),
    ...(key === undefined ? {} : { key }),
  };
}

function problem(location: CellLocation, code: string, message: string): CellProblem {
  return { location, code, message };
}

function keyOf(row: ImportRow, field: string): string | undefined {
  const value = row.values[field];
  return value === undefined ? undefined : String(value);
}

interface Group {
  readonly row: ImportRow;
  readonly variants: ImportRow[];
  readonly images: ImportRow[];
}

function collectProducts(rows: readonly ImportRow[], problems: CellProblem[]): Map<string, Group> {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = keyOf(row, IMPORT_KEY_FIELDS.KEY);
    if (key === undefined) {
      problems.push(
        problem(
          rowLocation(row, IMPORT_KEY_FIELDS.KEY),
          IMPORT_DETAIL_CODES.REQUIRED,
          IMPORT_MESSAGES.REQUIRED,
        ),
      );
    } else if (groups.has(key)) {
      problems.push(
        problem(
          rowLocation(row, IMPORT_KEY_FIELDS.KEY, key),
          IMPORT_DETAIL_CODES.DUPLICATE_ITEM,
          IMPORT_MESSAGES.DUPLICATE_KEY,
        ),
      );
    } else {
      groups.set(key, { row, variants: [], images: [] });
    }
  }
  return groups;
}

function attachRows(
  rows: readonly ImportRow[],
  groups: ReadonlyMap<string, Group>,
  pick: (group: Group) => ImportRow[],
  problems: CellProblem[],
): void {
  for (const row of rows) {
    const key = keyOf(row, IMPORT_KEY_FIELDS.PRODUCT_KEY);
    const group = key === undefined ? undefined : groups.get(key);
    if (group !== undefined) {
      pick(group).push(row);
    } else if (key === undefined) {
      problems.push(
        problem(
          rowLocation(row, IMPORT_KEY_FIELDS.PRODUCT_KEY),
          IMPORT_DETAIL_CODES.REQUIRED,
          IMPORT_MESSAGES.REQUIRED,
        ),
      );
    } else {
      problems.push(
        problem(
          rowLocation(row, IMPORT_KEY_FIELDS.PRODUCT_KEY, key),
          IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND,
          IMPORT_MESSAGES.UNKNOWN_PRODUCT_KEY,
        ),
      );
    }
  }
}

/** Candidates in the order of the products sheet. */
export function groupRows(
  products: readonly ImportRow[],
  variants: readonly ImportRow[],
  images: readonly ImportRow[],
): GroupingResult {
  const problems: CellProblem[] = [];
  const groups = collectProducts(products, problems);
  attachRows(variants, groups, (group) => group.variants, problems);
  attachRows(images, groups, (group) => group.images, problems);

  const candidates: CandidateProduct[] = [];
  for (const [key, group] of groups) {
    if (group.variants.length === 0) {
      problems.push(
        problem(
          rowLocation(group.row, IMPORT_KEY_FIELDS.KEY, key),
          IMPORT_DETAIL_CODES.VARIANTS_REQUIRED,
          IMPORT_MESSAGES.VARIANTS_REQUIRED,
        ),
      );
    } else {
      candidates.push({ key, row: group.row, variants: group.variants, images: group.images });
    }
  }
  return { candidates, problems };
}

function without(row: ImportRow, field: string): FieldValues {
  return Object.fromEntries(
    Object.entries(row.values).filter(
      (entry): entry is [string, ImportValue] => entry[0] !== field && entry[1] !== undefined,
    ),
  );
}

/** The candidate as a create-product body; fields with a blank cell are left out. */
export function toProductBody(candidate: CandidateProduct): ProductBodyDraft {
  const images = candidate.images.map((row) => without(row, IMPORT_KEY_FIELDS.PRODUCT_KEY));
  return {
    ...without(candidate.row, IMPORT_KEY_FIELDS.KEY),
    variants: candidate.variants.map((row) => without(row, IMPORT_KEY_FIELDS.PRODUCT_KEY)),
    ...(images.length === 0 ? {} : { images }),
  };
}
