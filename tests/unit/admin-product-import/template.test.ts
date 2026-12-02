import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  IMPORT_COLUMNS,
  IMPORT_SHEETS,
  TEMPLATE_EXAMPLE,
} from '../../../src/constants/admin-product-import.constants.js';
import type { AdminCatalogOptions } from '../../../src/modules/admin-catalog/admin-catalog-options.service.js';
import { mapSheet } from '../../../src/modules/admin-product-import/admin-product-import.columns.js';
import { groupRows } from '../../../src/modules/admin-product-import/admin-product-import.grouping.js';
import { buildImportTemplate } from '../../../src/modules/admin-product-import/admin-product-import.template.js';
import { validateCandidates } from '../../../src/modules/admin-product-import/admin-product-import.validation.js';
import { readWorkbook } from '../../../src/modules/admin-product-import/admin-product-import.workbook.js';

const OPTIONS: AdminCatalogOptions = {
  brands: [{ id: 'b1', name: 'Aeroflex', slug: 'aeroflex' }],
  categories: [
    {
      id: 'c1',
      name: 'Giày',
      slug: 'giay',
      children: [{ id: 'c2', name: 'Giày chạy bộ', slug: 'giay-chay-bo' }],
    },
  ],
  sports: [{ id: 's1', name: 'Chạy bộ', slug: 'chay-bo' }],
  colors: [{ code: 'black', label: 'Đen', hex: '#000000' }],
  sizes: [],
  genders: [],
  statuses: [],
  sorts: [],
};

describe('buildImportTemplate', () => {
  it('has the three import sheets with their headers and a reference sheet', async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(new Uint8Array(await buildImportTemplate(OPTIONS)).buffer);

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      IMPORT_SHEETS.PRODUCTS,
      IMPORT_SHEETS.VARIANTS,
      IMPORT_SHEETS.IMAGES,
      IMPORT_SHEETS.REFERENCE,
    ]);
    const variants = workbook.getWorksheet(IMPORT_SHEETS.VARIANTS);
    expect(variants?.getRow(1).values).toEqual([
      undefined,
      ...IMPORT_COLUMNS.variants.map((column) => column.field),
    ]);
    const reference = workbook.getWorksheet(IMPORT_SHEETS.REFERENCE);
    expect(reference?.getColumn(2).values).toEqual([undefined, 'category', 'giay', 'giay-chay-bo']);
  });

  it('has an example product that passes the import validation', async () => {
    const raw = await readWorkbook(await buildImportTemplate(OPTIONS));
    const rows = (name: 'products' | 'variants' | 'images') => {
      const sheet = raw.sheets.get(name);
      return sheet === undefined ? [] : mapSheet(sheet).rows;
    };
    const grouped = groupRows(rows('products'), rows('variants'), rows('images'));
    const outcome = validateCandidates(grouped.candidates);

    expect([...raw.problems, ...grouped.problems, ...outcome.problems]).toEqual([]);
    expect(outcome.products[0]?.input).toMatchObject({
      brand: 'aeroflex',
      category: 'giay-chay-bo',
      sports: ['chay-bo'],
      variants: [{ sku: TEMPLATE_EXAMPLE.SKU, color: 'black' }],
    });
  });
});
