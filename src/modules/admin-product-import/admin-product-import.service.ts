/**
 * Orchestrates the Excel import: container safety -> workbook -> columns -> grouping ->
 * schema -> one batch lookup -> 422 / 409 / dry-run summary / all-or-nothing insert.
 */
import {
  FIRST_DATA_ROW_NUMBER,
  IMPORT_DETAIL_CODES,
  IMPORT_MESSAGES,
  IMPORT_SHEETS,
  type ImportSheetName,
} from '../../constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { BadRequestError } from '../../lib/errors/http-errors.js';
import type { AdminCatalogOptionsService } from '../admin-catalog/admin-catalog-options.service.js';
import { assertRequiredColumns, mapSheet } from './admin-product-import.columns.js';
import { importConflict, validationFailed } from './admin-product-import.details.js';
import { groupRows } from './admin-product-import.grouping.js';
import {
  collectLookupRequest,
  conflictProblems,
  referenceProblems,
  resolvedReferences,
} from './admin-product-import.references.js';
import { buildImportTemplate } from './admin-product-import.template.js';
import type {
  CellProblem,
  ImportFile,
  ImportResult,
  ImportRow,
  ImportWarning,
  ProductImportRepository,
  RawWorkbook,
  ValidatedProduct,
} from './admin-product-import.types.js';
import { validateCandidates } from './admin-product-import.validation.js';
import { readWorkbook } from './admin-product-import.workbook.js';
import { assertSafeXlsxContainer } from './admin-product-import.xlsx-container.js';

export interface ImportOptions {
  /** Validate everything (lookups included) and write nothing. */
  readonly dryRun: boolean;
}

export interface ProductImportService {
  importWorkbook(file: ImportFile | undefined, options: ImportOptions): Promise<ImportResult>;
  /** The .xlsx template, with the current brand/category/sport slugs and color codes. */
  buildTemplate(): Promise<Buffer>;
}

export interface ProductImportServiceDependencies {
  readonly repository: ProductImportRepository;
  readonly options: Pick<AdminCatalogOptionsService, 'getOptions'>;
}

interface MappedWorkbook {
  readonly rows: Readonly<Record<ImportSheetName, readonly ImportRow[]>>;
  readonly warnings: readonly ImportWarning[];
}

function mapWorkbook(workbook: RawWorkbook): MappedWorkbook {
  const read = (name: ImportSheetName) => {
    const sheet = workbook.sheets.get(name);
    return sheet === undefined ? { rows: [], warnings: [] } : mapSheet(sheet);
  };
  const products = read(IMPORT_SHEETS.PRODUCTS);
  const variants = read(IMPORT_SHEETS.VARIANTS);
  const images = read(IMPORT_SHEETS.IMAGES);
  return {
    rows: { products: products.rows, variants: variants.rows, images: images.rows },
    warnings: [...products.warnings, ...variants.warnings, ...images.warnings],
  };
}

const NO_PRODUCTS_PROBLEM: CellProblem = Object.freeze({
  location: { sheet: IMPORT_SHEETS.PRODUCTS, row: FIRST_DATA_ROW_NUMBER },
  code: IMPORT_DETAIL_CODES.REQUIRED,
  message: IMPORT_MESSAGES.NO_PRODUCTS,
});

function summarize(products: readonly ValidatedProduct[]) {
  return {
    products: products.length,
    variants: products.reduce((sum, product) => sum + product.input.variants.length, 0),
    images: products.reduce((sum, product) => sum + product.input.images.length, 0),
  };
}

async function readFile(file: ImportFile | undefined): Promise<RawWorkbook> {
  if (file === undefined) {
    throw new BadRequestError({
      code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
      message: IMPORT_MESSAGES.FILE_REQUIRED,
    });
  }
  await assertSafeXlsxContainer(file.buffer);
  const workbook = await readWorkbook(file.buffer);
  assertRequiredColumns(workbook.sheets);
  return workbook;
}

export function createProductImportService(
  deps: ProductImportServiceDependencies,
): ProductImportService {
  async function importWorkbook(
    file: ImportFile | undefined,
    options: ImportOptions,
  ): Promise<ImportResult> {
    const workbook = await readFile(file);
    const { rows, warnings } = mapWorkbook(workbook);
    const grouped = groupRows(rows.products, rows.variants, rows.images);
    const validated = validateCandidates(grouped.candidates);
    const lookup = await deps.repository.lookup(collectLookupRequest(validated.products));

    const problems = [
      ...(rows.products.length === 0 ? [NO_PRODUCTS_PROBLEM] : []),
      ...workbook.problems,
      ...grouped.problems,
      ...validated.problems,
      ...referenceProblems(validated.products, lookup),
    ];
    if (problems.length > 0) {
      throw validationFailed(problems);
    }
    const conflicts = conflictProblems(validated.products, lookup);
    if (conflicts.length > 0) {
      throw importConflict(conflicts);
    }

    if (options.dryRun) {
      return {
        dryRun: true,
        created: 0,
        valid: true,
        summary: summarize(validated.products),
        warnings,
      };
    }

    const inserted = await deps.repository.importProducts(
      validated.products.map((product) => ({
        input: product.input,
        references: resolvedReferences(product, lookup),
      })),
    );
    return {
      dryRun: false,
      created: inserted.length,
      products: validated.products.flatMap(({ candidate }, index) => {
        const product = inserted[index];
        return product === undefined
          ? []
          : [
              {
                key: candidate.key,
                row: candidate.row.rowNumber,
                id: product.id,
                slug: product.slug,
              },
            ];
      }),
      warnings,
    };
  }

  async function buildTemplate(): Promise<Buffer> {
    return buildImportTemplate(await deps.options.getOptions());
  }

  return Object.freeze({ importWorkbook, buildTemplate });
}
