import type { ImportSheetName } from '../../constants/admin-product-import.constants.js';
import type { ResolvedReferences } from '../admin-products/admin-products.references.js';
import type { CreateProductInput } from '../admin-products/admin-products.schemas.js';
import type { InsertedProduct } from '../admin-products/admin-products.write.repository.js';

/** A non-empty cell after normalization (formulas, dates, errors and floats never get here). */
export type CellScalar = string | number | boolean;

/** A cell value after the column kind was applied (`sports` becomes a list). */
export type ImportValue = CellScalar | readonly string[];

/** Where a problem is: `variants!C7`, or the whole row when the column is absent. */
export interface CellLocation {
  readonly sheet: ImportSheetName;
  readonly row: number;
  /** Column letter (`C`); undefined when the sheet has no such column. */
  readonly column?: string;
  /** Product key the row belongs to, when known. */
  readonly key?: string;
}

export interface CellProblem {
  readonly location: CellLocation;
  readonly code: string;
  readonly message: string;
}

/** A row as read from the workbook: normalized cells by 1-based column number. */
export interface RawRow {
  readonly rowNumber: number;
  readonly cells: ReadonlyMap<number, CellScalar>;
}

export interface RawHeader {
  readonly column: number;
  readonly label: string;
}

export interface RawSheet {
  readonly name: ImportSheetName;
  readonly headers: readonly RawHeader[];
  readonly rows: readonly RawRow[];
}

export interface RawWorkbook {
  readonly sheets: ReadonlyMap<ImportSheetName, RawSheet>;
  /** Cells that could not be read (formula, date, float, error value). */
  readonly problems: readonly CellProblem[];
}

/** A data row whose cells are keyed by product-body field (`sku`, `basePrice`). */
export interface ImportRow {
  readonly sheet: ImportSheetName;
  readonly rowNumber: number;
  readonly values: Readonly<Partial<Record<string, ImportValue>>>;
  /** Column letter of each field present in the header row. */
  readonly columns: Readonly<Partial<Record<string, string>>>;
}

export interface ImportWarning {
  readonly path: string;
  readonly message: string;
}

export interface MappedSheet {
  readonly rows: readonly ImportRow[];
  readonly warnings: readonly ImportWarning[];
}

/** One product row with the variant and image rows that name its key. */
export interface CandidateProduct {
  readonly key: string;
  readonly row: ImportRow;
  readonly variants: readonly ImportRow[];
  readonly images: readonly ImportRow[];
}

export interface GroupingResult {
  readonly candidates: readonly CandidateProduct[];
  readonly problems: readonly CellProblem[];
}

/** A candidate that passed the product schema. */
export interface ValidatedProduct {
  readonly candidate: CandidateProduct;
  readonly input: CreateProductInput;
}

export interface ValidationOutcome {
  readonly products: readonly ValidatedProduct[];
  readonly problems: readonly CellProblem[];
}

/** An issue path inside one product body, e.g. `['variants', 2, 'sku']`. */
export type BodyPath = readonly PropertyKey[];

/** Everything the file names, looked up in one batch (no query per product). */
export interface LookupRequest {
  readonly brands: readonly string[];
  readonly categories: readonly string[];
  readonly sports: readonly string[];
  readonly colors: readonly string[];
  readonly skus: readonly string[];
  /** Explicit slugs only (derived ones are made unique while inserting). */
  readonly slugs: readonly string[];
}

export interface CatalogLookup {
  /** Id by slug. */
  readonly brands: ReadonlyMap<string, string>;
  readonly categories: ReadonlyMap<string, string>;
  readonly sports: ReadonlyMap<string, string>;
  readonly colors: ReadonlySet<string>;
  /** Skus and product slugs of the request that already exist. */
  readonly existingSkus: ReadonlySet<string>;
  readonly existingSlugs: ReadonlySet<string>;
}

/** One product ready to insert, with its references already resolved. */
export interface ImportItem {
  readonly input: CreateProductInput;
  readonly references: ResolvedReferences;
}

export interface ProductImportRepository {
  lookup(request: LookupRequest): Promise<CatalogLookup>;
  /**
   * Insert every item, in order, in ONE transaction (all or nothing).
   * @throws ConflictError (409 IMPORT_CONFLICT) when a sku/slug was taken meanwhile
   */
  importProducts(items: readonly ImportItem[]): Promise<readonly InsertedProduct[]>;
}

export interface ImportSummary {
  readonly products: number;
  readonly variants: number;
  readonly images: number;
}

export interface ImportedProduct {
  readonly key: string;
  /** Row of the product in the products sheet. */
  readonly row: number;
  readonly id: string;
  readonly slug: string;
}

export interface DryRunResult {
  readonly dryRun: true;
  readonly created: 0;
  readonly valid: true;
  readonly summary: ImportSummary;
  readonly warnings: readonly ImportWarning[];
}

export interface CommittedResult {
  readonly dryRun: false;
  readonly created: number;
  readonly products: readonly ImportedProduct[];
  readonly warnings: readonly ImportWarning[];
}

export type ImportResult = DryRunResult | CommittedResult;

/** The uploaded file as multer hands it over (only the bytes are read). */
export interface ImportFile {
  readonly buffer: Buffer;
}
