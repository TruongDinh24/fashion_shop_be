/**
 * Safety checks on the .xlsx ZIP container, run BEFORE exceljs touches the file:
 * 1. magic bytes `PK\x03\x04`;
 * 2. the central directory (read without decompressing anything): entry count, declared total
 *    size, per-entry compression ratio, and the two SpreadsheetML parts;
 * 3. every entry is then inflated as a stream, counting bytes, so a header that under-declares
 *    its size is caught (yauzl `validateEntrySizes`) before exceljs inflates it again.
 */
import type { Readable } from 'node:stream';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import {
  IMPORT_LIMITS,
  IMPORT_MESSAGES,
  REQUIRED_ZIP_ENTRIES,
  ZIP_SIGNATURE,
} from '../../constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { UnsupportedMediaTypeError } from '../../lib/errors/http-errors.js';

const DIRECTORY_SUFFIX = '/';

function invalidFile(message: string = IMPORT_MESSAGES.INVALID_FILE, cause?: Error): Error {
  return new UnsupportedMediaTypeError({
    code: ERROR_CODES.IMPORT_INVALID_FILE,
    message,
    ...(cause === undefined ? {} : { cause }),
  });
}

function unsafeArchive(): Error {
  return invalidFile(IMPORT_MESSAGES.UNSAFE_ARCHIVE);
}

function hasZipSignature(buffer: Buffer): boolean {
  return ZIP_SIGNATURE.every((byte, index) => buffer[index] === byte);
}

async function openZip(buffer: Buffer): Promise<ZipFile> {
  try {
    return await yauzl.fromBufferPromise(buffer, {
      lazyEntries: true,
      autoClose: false,
      validateEntrySizes: true,
    });
  } catch (error) {
    throw invalidFile(IMPORT_MESSAGES.INVALID_FILE, error instanceof Error ? error : undefined);
  }
}

async function readCentralDirectory(zip: ZipFile): Promise<readonly Entry[]> {
  if (zip.entryCount > IMPORT_LIMITS.MAX_ZIP_ENTRIES) {
    throw unsafeArchive();
  }
  const entries: Entry[] = [];
  try {
    for await (const entry of zip.eachEntry()) {
      entries.push(entry);
    }
  } catch (error) {
    throw invalidFile(IMPORT_MESSAGES.INVALID_FILE, error instanceof Error ? error : undefined);
  }
  return entries;
}

function isTooCompressed(entry: Entry): boolean {
  if (entry.uncompressedSize < IMPORT_LIMITS.RATIO_CHECK_MIN_BYTES) {
    return false;
  }
  return (
    entry.compressedSize === 0 ||
    entry.uncompressedSize / entry.compressedSize > IMPORT_LIMITS.MAX_COMPRESSION_RATIO
  );
}

/** Checks on the declared sizes and names only; nothing has been inflated yet. */
function assertDirectoryIsSafe(entries: readonly Entry[]): void {
  const declaredTotal = entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0);
  if (declaredTotal > IMPORT_LIMITS.MAX_UNCOMPRESSED_BYTES || entries.some(isTooCompressed)) {
    throw unsafeArchive();
  }
  const names = new Set(entries.map((entry) => entry.fileName));
  if (!REQUIRED_ZIP_ENTRIES.every((name) => names.has(name))) {
    throw invalidFile();
  }
}

/** Bytes produced by `stream`; rejects as soon as `budget` is exceeded. */
function countBytes(stream: Readable, budget: number): Promise<number> {
  return new Promise((resolve, reject) => {
    let count = 0;
    stream.on('data', (chunk: Buffer) => {
      count += chunk.length;
      if (count > budget) {
        stream.destroy();
        reject(unsafeArchive());
      }
    });
    stream.on('error', (error: Error) => {
      reject(invalidFile(IMPORT_MESSAGES.UNSAFE_ARCHIVE, error));
    });
    stream.on('end', () => {
      resolve(count);
    });
  });
}

/** Inflate every entry once, in order, without keeping the output. */
async function assertActualSizes(zip: ZipFile, entries: readonly Entry[]): Promise<void> {
  let remaining: number = IMPORT_LIMITS.MAX_UNCOMPRESSED_BYTES;
  for (const entry of entries) {
    if (entry.fileName.endsWith(DIRECTORY_SUFFIX)) {
      continue;
    }
    let stream: Readable;
    try {
      stream = await zip.openReadStreamPromise(entry);
    } catch (error) {
      throw invalidFile(IMPORT_MESSAGES.INVALID_FILE, error instanceof Error ? error : undefined);
    }
    remaining -= await countBytes(stream, remaining);
  }
}

/**
 * Resolves when `buffer` is a ZIP that is safe to hand to exceljs and looks like a workbook.
 * @throws UnsupportedMediaTypeError (415 IMPORT_INVALID_FILE) otherwise
 */
export async function assertSafeXlsxContainer(buffer: Buffer): Promise<void> {
  if (!hasZipSignature(buffer)) {
    throw invalidFile();
  }
  const zip = await openZip(buffer);
  try {
    const entries = await readCentralDirectory(zip);
    assertDirectoryIsSafe(entries);
    await assertActualSizes(zip, entries);
  } finally {
    zip.close();
  }
}
