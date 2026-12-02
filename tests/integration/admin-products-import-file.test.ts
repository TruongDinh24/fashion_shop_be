/**
 * The file side of the admin Excel import against the real app: auth, the multipart part,
 * content checks, row caps, missing columns, and the template download.
 */
import ExcelJS from 'exceljs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  IMPORT_LIMITS,
  IMPORT_SHEETS,
  TEMPLATE_FILE_NAME,
  XLSX_MIME_TYPE,
} from '../../src/constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import { BRAND_SLUGS, COLOR_CODES } from '../helpers/catalog-fixture-data.js';
import { PNG_BYTES } from '../helpers/image-fixtures.js';
import { postImport, TEMPLATE_PATH, type ImportErrorBody } from '../helpers/import-api.js';
import {
  buildXlsx,
  PRODUCT_HEADERS,
  productRows,
  validImportSheets,
  VARIANT_HEADERS,
} from '../helpers/xlsx-builder.js';

function errorCode(body: object): string {
  return (body as ImportErrorBody).error.code;
}

describe('admin Excel product import: file handling', () => {
  const context = useAdminTestContext();

  async function adminToken(): Promise<string> {
    return (await context.registerAdmin()).token;
  }

  it('answers 401 without a token', async () => {
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()));
    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('answers 403 for a customer', async () => {
    const customer = await context.registerCustomer();
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()), {
      token: customer.token,
    });
    expect(response.status).toBe(HTTP_STATUS.FORBIDDEN);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED without a file', async () => {
    const response = await postImport(context.testApp.app, undefined, {
      token: await adminToken(),
    });
    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(errorCode(response.body as object)).toBe(ERROR_CODES.UPLOAD_FILE_REQUIRED);
  });

  it('answers 400 UPLOAD_FILE_REQUIRED for a file under another field', async () => {
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()), {
      token: await adminToken(),
      field: 'files',
    });
    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(errorCode(response.body as object)).toBe(ERROR_CODES.UPLOAD_FILE_REQUIRED);
  });

  it('answers 415 IMPORT_INVALID_FILE for a PNG renamed .xlsx', async () => {
    const response = await postImport(context.testApp.app, PNG_BYTES, {
      token: await adminToken(),
    });
    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(errorCode(response.body as object)).toBe(ERROR_CODES.IMPORT_INVALID_FILE);
  });

  it('answers 415 IMPORT_INVALID_FILE for a declared type that is not a workbook', async () => {
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()), {
      token: await adminToken(),
      filename: 'p.png',
      contentType: 'image/png',
    });
    expect(response.status).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
    expect(errorCode(response.body as object)).toBe(ERROR_CODES.IMPORT_INVALID_FILE);
  });

  it('accepts application/octet-stream for a real workbook', async () => {
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()), {
      token: await adminToken(),
      dryRun: true,
      contentType: 'application/octet-stream',
    });
    expect(response.status).toBe(HTTP_STATUS.OK);
  });

  it('answers 413 UPLOAD_TOO_LARGE above the size limit', async () => {
    const response = await postImport(
      context.testApp.app,
      Buffer.alloc(IMPORT_LIMITS.MAX_FILE_BYTES + 1),
      { token: await adminToken() },
    );
    expect(response.status).toBe(HTTP_STATUS.PAYLOAD_TOO_LARGE);
    expect(errorCode(response.body as object)).toBe(ERROR_CODES.UPLOAD_TOO_LARGE);
  });

  it('answers 422 IMPORT_TOO_MANY_ROWS above the product cap', async () => {
    const template = productRows()[1] ?? [];
    const products = [
      PRODUCT_HEADERS,
      ...Array.from({ length: IMPORT_LIMITS.MAX_PRODUCTS + 1 }, (_, index) =>
        template.map((cell, column) => (column === 0 ? `K${index}` : cell)),
      ),
    ];
    const response = await postImport(
      context.testApp.app,
      await buildXlsx(validImportSheets({ products })),
      { token: await adminToken() },
    );
    expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(errorCode(response.body as object)).toBe(ERROR_CODES.IMPORT_TOO_MANY_ROWS);
  });

  it('answers 422 IMPORT_MISSING_COLUMNS for a missing sheet or header', async () => {
    const variants = [
      VARIANT_HEADERS.filter((header) => header !== 'sku'),
      ['P1', '42', COLOR_CODES.BLACK],
    ];
    const response = await postImport(
      context.testApp.app,
      await buildXlsx(validImportSheets({ variants })),
      { token: await adminToken() },
    );
    expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    const body = response.body as ImportErrorBody;
    expect(body.error.code).toBe(ERROR_CODES.IMPORT_MISSING_COLUMNS);
    expect(body.error.details?.map((detail) => detail.path)).toEqual([
      `${IMPORT_SHEETS.VARIANTS}.sku`,
    ]);
  });

  it('serves a template that exceljs can open again, with the current reference data', async () => {
    const response = await request(context.testApp.app)
      .get(TEMPLATE_PATH)
      .set('Authorization', `Bearer ${await adminToken()}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          callback(null, Buffer.concat(chunks));
        });
      });

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.headers['content-type']).toContain(XLSX_MIME_TYPE);
    expect(response.headers['content-disposition']).toContain(TEMPLATE_FILE_NAME);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(new Uint8Array(response.body as Buffer).buffer);
    const reference = workbook.getWorksheet(IMPORT_SHEETS.REFERENCE);
    expect(reference?.getColumn(1).values).toContain(BRAND_SLUGS.AEROFLEX);
    expect(workbook.getWorksheet(IMPORT_SHEETS.PRODUCTS)?.getRow(1).values).toEqual([
      undefined,
      ...PRODUCT_HEADERS,
    ]);
  });

  it('answers 401 for the template without a token', async () => {
    const response = await request(context.testApp.app).get(TEMPLATE_PATH);
    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });
});
