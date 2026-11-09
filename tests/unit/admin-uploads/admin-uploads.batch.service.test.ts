import { describe, expect, it, vi } from 'vitest';
import {
  BATCH_IMAGE_UPLOAD,
  PRODUCT_IMAGE_UPLOAD,
  UPLOAD_MESSAGES,
} from '../../../src/constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { createAdminUploadsService } from '../../../src/modules/admin-uploads/admin-uploads.service.js';
import {
  createFakeStorage,
  FAKE_STORAGE_BASE_URL,
  JPEG_BYTES,
  PNG_BYTES,
  SCRIPT_BYTES,
  WEBP_BYTES,
  type FakeStorageOptions,
} from '../../helpers/image-fixtures.js';

function file(buffer: Buffer, mimetype: string) {
  return { buffer, mimetype, size: buffer.length };
}

const JPEG = file(JPEG_BYTES, 'image/jpeg');
const PNG = file(PNG_BYTES, 'image/png');
const WEBP = file(WEBP_BYTES, 'image/webp');

function build(options?: FakeStorageOptions) {
  const storage = createFakeStorage(options);
  const logger = { warn: vi.fn() };
  let counter = 0;
  const service = createAdminUploadsService({
    storage,
    logger,
    generateId: () => {
      counter += 1;
      return `id-${String(counter)}`;
    },
  });
  return { storage, logger, service };
}

function urlOf(id: string): string {
  return `${FAKE_STORAGE_BASE_URL}/${PRODUCT_IMAGE_UPLOAD.FOLDER}/${id}`;
}

describe('admin uploads service: batch', () => {
  it('stores every image and returns the urls in the order the files were sent', async () => {
    const { storage, service } = build();

    const result = await service.uploadProductImages([JPEG, PNG, WEBP]);

    expect(result.map((stored) => stored.url)).toEqual([
      urlOf('id-1'),
      urlOf('id-2'),
      urlOf('id-3'),
    ]);
    expect(storage.calls.map((call) => call.options.mimeType)).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
  });

  it('keeps the order even when uploads finish out of order', async () => {
    const { service } = build();
    const files = Array.from({ length: BATCH_IMAGE_UPLOAD.CONCURRENCY * 2 }, () => JPEG);

    const result = await service.uploadProductImages(files);

    expect(result.map((stored) => stored.url)).toEqual(
      files.map((_, index) => urlOf(`id-${String(index + 1)}`)),
    );
  });

  it('uploads at most CONCURRENCY files at the same time', async () => {
    const { storage, service } = build();
    const files = Array.from({ length: BATCH_IMAGE_UPLOAD.CONCURRENCY * 3 }, () => JPEG);

    await service.uploadProductImages(files);

    expect(storage.maxInFlight).toBe(BATCH_IMAGE_UPLOAD.CONCURRENCY);
  });

  it('rejects an empty batch with 400 UPLOAD_FILE_REQUIRED', async () => {
    const { storage, service } = build();

    await expect(service.uploadProductImages([])).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
      message: UPLOAD_MESSAGES.FILES_REQUIRED,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('rejects more files than MAX_FILES with 400 UPLOAD_TOO_MANY_FILES', async () => {
    const { storage, service } = build();
    const files = Array.from({ length: BATCH_IMAGE_UPLOAD.MAX_FILES + 1 }, () => JPEG);

    await expect(service.uploadProductImages(files)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      code: ERROR_CODES.UPLOAD_TOO_MANY_FILES,
      message: UPLOAD_MESSAGES.TOO_MANY_FILES,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('validates ALL files before uploading any: one bad file stores nothing', async () => {
    const { storage, service } = build();

    await expect(
      service.uploadProductImages([JPEG, PNG, file(SCRIPT_BYTES, 'image/jpeg')]),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      code: ERROR_CODES.UPLOAD_INVALID_TYPE,
    });
    expect(storage.calls).toHaveLength(0);
    expect(storage.removed).toHaveLength(0);
  });

  it('rejects an oversized file in the batch with 413 before storing anything', async () => {
    const { storage, service } = build();

    await expect(
      service.uploadProductImages([
        JPEG,
        { buffer: JPEG_BYTES, mimetype: 'image/jpeg', size: PRODUCT_IMAGE_UPLOAD.MAX_BYTES + 1 },
      ]),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.PAYLOAD_TOO_LARGE,
      code: ERROR_CODES.UPLOAD_TOO_LARGE,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('removes the images already stored when a later upload fails, and answers 503', async () => {
    const { storage, service } = build({ failPutAt: [2] });
    // CONCURRENCY is 4, so put calls 0-3 start together; call 2 fails, the others succeed.
    const files = [JPEG, PNG, WEBP, JPEG];

    await expect(service.uploadProductImages(files)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.SERVICE_UNAVAILABLE,
      code: ERROR_CODES.STORAGE_UPLOAD_FAILED,
    });

    const removedIds = storage.removed.map((entry) => entry.publicId).sort();
    expect(removedIds).toEqual(['id-1', 'id-2', 'id-4']);
    expect(storage.removed.every((entry) => entry.folder === PRODUCT_IMAGE_UPLOAD.FOLDER)).toBe(
      true,
    );
  });

  it('does not start the remaining uploads once one has failed', async () => {
    const { storage, service } = build({ failPutAt: [0] });
    const files = Array.from({ length: BATCH_IMAGE_UPLOAD.CONCURRENCY * 3 }, () => JPEG);

    await expect(service.uploadProductImages(files)).rejects.toMatchObject({
      code: ERROR_CODES.STORAGE_UPLOAD_FAILED,
    });

    expect(storage.calls.length).toBeLessThan(files.length);
  });

  it('logs a warning when a cleanup removal fails and still reports the original error', async () => {
    const storage = createFakeStorage({ failPutAt: [1] });
    const logger = { warn: vi.fn() };
    const failingRemove = vi.spyOn(storage, 'remove').mockRejectedValue(new Error('cdn down'));
    const service = createAdminUploadsService({ storage, logger });

    await expect(service.uploadProductImages([JPEG, PNG])).rejects.toMatchObject({
      code: ERROR_CODES.STORAGE_UPLOAD_FAILED,
    });

    expect(failingRemove).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});
