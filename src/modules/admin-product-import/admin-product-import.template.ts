/**
 * The downloadable .xlsx template: the three import sheets (headers + one example product)
 * and a `reference` sheet listing the brand, category and sport slugs and the color codes
 * that the import accepts today.
 */
import ExcelJS from 'exceljs';
import {
  IMPORT_COLUMNS,
  IMPORT_SHEETS,
  TEMPLATE_COLUMN_WIDTH,
  TEMPLATE_EXAMPLE,
  TEMPLATE_REFERENCE_HEADERS,
  type ImportSheetName,
} from '../../constants/admin-product-import.constants.js';
import { DEFAULT_PRODUCT_STATUS } from '../../constants/catalog.constants.js';
import type { AdminCatalogOptions } from '../admin-catalog/admin-catalog-options.service.js';
import type { CellScalar } from './admin-product-import.types.js';

type ExampleRow = Readonly<Partial<Record<string, CellScalar>>>;

interface ReferenceLists {
  readonly brands: readonly string[];
  readonly categories: readonly string[];
  readonly sports: readonly string[];
  readonly colors: readonly string[];
}

function referenceLists(options: AdminCatalogOptions): ReferenceLists {
  return {
    brands: options.brands.map((brand) => brand.slug),
    categories: options.categories.flatMap((category) => [
      category.slug,
      ...category.children.map((child) => child.slug),
    ]),
    sports: options.sports.map((sport) => sport.slug),
    colors: options.colors.map((color) => color.code),
  };
}

function examples(lists: ReferenceLists): Readonly<Record<ImportSheetName, ExampleRow>> {
  const color = lists.colors[0] ?? TEMPLATE_EXAMPLE.COLOR;
  return {
    products: {
      key: TEMPLATE_EXAMPLE.KEY,
      name: TEMPLATE_EXAMPLE.NAME,
      description: TEMPLATE_EXAMPLE.DESCRIPTION,
      gender: TEMPLATE_EXAMPLE.GENDER,
      status: DEFAULT_PRODUCT_STATUS,
      basePrice: TEMPLATE_EXAMPLE.BASE_PRICE,
      brand: lists.brands[0] ?? TEMPLATE_EXAMPLE.BRAND,
      category: lists.categories.at(-1) ?? TEMPLATE_EXAMPLE.CATEGORY,
      sports: lists.sports[0] ?? TEMPLATE_EXAMPLE.SPORT,
    },
    variants: {
      productKey: TEMPLATE_EXAMPLE.KEY,
      sku: TEMPLATE_EXAMPLE.SKU,
      size: TEMPLATE_EXAMPLE.SIZE,
      color,
      stockQuantity: TEMPLATE_EXAMPLE.STOCK_QUANTITY,
    },
    images: {
      productKey: TEMPLATE_EXAMPLE.KEY,
      url: TEMPLATE_EXAMPLE.IMAGE_URL,
      alt: TEMPLATE_EXAMPLE.IMAGE_ALT,
      position: TEMPLATE_EXAMPLE.IMAGE_POSITION,
    },
  };
}

function addHeaderRow(sheet: ExcelJS.Worksheet, headers: readonly string[]): void {
  const row = sheet.addRow([...headers]);
  row.font = { bold: true };
  sheet.columns.forEach((column) => {
    column.width = TEMPLATE_COLUMN_WIDTH;
  });
}

function addImportSheet(
  workbook: ExcelJS.Workbook,
  name: ImportSheetName,
  example: ExampleRow,
): void {
  const sheet = workbook.addWorksheet(name);
  const fields = IMPORT_COLUMNS[name].map((column) => column.field);
  addHeaderRow(sheet, fields);
  sheet.addRow(fields.map((field) => example[field] ?? null));
}

function addReferenceSheet(workbook: ExcelJS.Workbook, lists: ReferenceLists): void {
  const sheet = workbook.addWorksheet(IMPORT_SHEETS.REFERENCE);
  addHeaderRow(sheet, TEMPLATE_REFERENCE_HEADERS);
  const columns = [lists.brands, lists.categories, lists.sports, lists.colors];
  const height = Math.max(0, ...columns.map((values) => values.length));
  for (let index = 0; index < height; index += 1) {
    sheet.addRow(columns.map((values) => values[index] ?? null));
  }
}

export async function buildImportTemplate(options: AdminCatalogOptions): Promise<Buffer> {
  const lists = referenceLists(options);
  const rows = examples(lists);
  const workbook = new ExcelJS.Workbook();
  addImportSheet(workbook, IMPORT_SHEETS.PRODUCTS, rows.products);
  addImportSheet(workbook, IMPORT_SHEETS.VARIANTS, rows.variants);
  addImportSheet(workbook, IMPORT_SHEETS.IMAGES, rows.images);
  addReferenceSheet(workbook, lists);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
