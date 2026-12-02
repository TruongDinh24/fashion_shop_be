import { describe, expect, it } from 'vitest';
import { IMPORT_LIMITS } from '../../../src/constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { AppError } from '../../../src/lib/errors/app-error.js';
import { assertSafeXlsxContainer } from '../../../src/modules/admin-product-import/admin-product-import.xlsx-container.js';
import { PNG_BYTES } from '../../helpers/image-fixtures.js';
import { buildXlsx, validImportSheets } from '../../helpers/xlsx-builder.js';
import { buildZip, docxLikeZip, xlsxLikeEntries } from '../../helpers/zip-builder.js';

const MIB = 1024 * 1024;

async function rejection(buffer: Buffer): Promise<AppError> {
  try {
    await assertSafeXlsxContainer(buffer);
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected a rejection');
}

async function expectInvalidFile(buffer: Buffer): Promise<void> {
  const error = await rejection(buffer);
  expect(error.statusCode).toBe(HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE);
  expect(error.code).toBe(ERROR_CODES.IMPORT_INVALID_FILE);
}

describe('assertSafeXlsxContainer', () => {
  it('accepts a workbook written by exceljs', async () => {
    await expect(assertSafeXlsxContainer(await buildXlsx(validImportSheets()))).resolves.toBe(
      undefined,
    );
  });

  it('accepts a minimal package that has the two SpreadsheetML parts', async () => {
    await expect(assertSafeXlsxContainer(buildZip(xlsxLikeEntries()))).resolves.toBe(undefined);
  });

  it('rejects a file that is not a ZIP (a PNG renamed .xlsx)', async () => {
    await expectInvalidFile(PNG_BYTES);
  });

  it('rejects an empty buffer', async () => {
    await expectInvalidFile(Buffer.alloc(0));
  });

  it('rejects a ZIP signature followed by garbage', async () => {
    await expectInvalidFile(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), PNG_BYTES]));
  });

  it('rejects a Word document (ZIP without xl/workbook.xml)', async () => {
    await expectInvalidFile(docxLikeZip());
  });

  it('rejects an archive with too many entries', async () => {
    const extra = Array.from({ length: IMPORT_LIMITS.MAX_ZIP_ENTRIES }, (_, index) => ({
      name: `xl/extra-${index}.xml`,
      data: Buffer.from('x'),
    }));
    await expectInvalidFile(buildZip(xlsxLikeEntries(extra)));
  });

  it('rejects a compression bomb (ratio over the limit)', async () => {
    const zeros = Buffer.alloc(2 * MIB);
    await expectInvalidFile(buildZip(xlsxLikeEntries([{ name: 'xl/bomb.xml', data: zeros }])));
  });

  it('rejects an archive whose declared total size is over the limit, before inflating', async () => {
    const declaredSize = MIB - 1;
    const count = Math.ceil(IMPORT_LIMITS.MAX_UNCOMPRESSED_BYTES / declaredSize) + 1;
    const extra = Array.from({ length: count }, (_, index) => ({
      name: `xl/part-${index}.xml`,
      data: Buffer.from('x'),
      store: true,
      declaredSize,
    }));
    await expectInvalidFile(buildZip(xlsxLikeEntries(extra)));
  });

  it('rejects an entry that inflates to more than its header declares', async () => {
    const zeros = Buffer.alloc(2 * MIB);
    await expectInvalidFile(
      buildZip(xlsxLikeEntries([{ name: 'xl/liar.xml', data: zeros, declaredSize: 100 }])),
    );
  });
});
