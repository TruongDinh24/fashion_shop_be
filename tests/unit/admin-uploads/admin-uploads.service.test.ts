import { describe, expect, it } from 'vitest';
import {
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
} from '../../helpers/image-fixtures.js';

const GENERATED_ID = '11111111-2222-4333-8444-555555555555';

function build() {
  const storage = createFakeStorage();
  const service = createAdminUploadsService({ storage, generateId: () => GENERATED_ID });
  return { storage, service };
}

function file(buffer: Buffer, mimetype: string) {
  return { buffer, mimetype, size: buffer.length };
}

describe('admin uploads service', () => {
  it('stores a valid image under a generated id and returns its url', async () => {
    const { storage, service } = build();

    const result = await service.uploadProductImage(file(JPEG_BYTES, 'image/jpeg'));

    expect(result).toEqual({
      url: `${FAKE_STORAGE_BASE_URL}/${PRODUCT_IMAGE_UPLOAD.FOLDER}/${GENERATED_ID}`,
    });
    expect(storage.calls).toHaveLength(1);
    expect(storage.calls[0]?.buffer).toBe(JPEG_BYTES);
    expect(storage.calls[0]?.options).toEqual({
      folder: PRODUCT_IMAGE_UPLOAD.FOLDER,
      publicId: GENERATED_ID,
      mimeType: 'image/jpeg',
    });
  });

  it('rejects a missing file with 400 UPLOAD_FILE_REQUIRED', async () => {
    const { storage, service } = build();

    await expect(service.uploadProductImage(undefined)).rejects.toMatchObject({
      statusCode: HTTP_STATUS.BAD_REQUEST,
      code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
      message: UPLOAD_MESSAGES.FILE_REQUIRED,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('rejects an empty file with 400 UPLOAD_FILE_REQUIRED', async () => {
    const { service } = build();

    await expect(
      service.uploadProductImage(file(Buffer.alloc(0), 'image/jpeg')),
    ).rejects.toMatchObject({ statusCode: HTTP_STATUS.BAD_REQUEST });
  });

  it('rejects a declared type outside the whitelist with 415 UPLOAD_INVALID_TYPE', async () => {
    const { storage, service } = build();

    await expect(service.uploadProductImage(file(JPEG_BYTES, 'image/gif'))).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      code: ERROR_CODES.UPLOAD_INVALID_TYPE,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('rejects a script labelled as an image (magic bytes do not match)', async () => {
    const { storage, service } = build();

    await expect(
      service.uploadProductImage(file(SCRIPT_BYTES, 'image/jpeg')),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      code: ERROR_CODES.UPLOAD_INVALID_TYPE,
      message: UPLOAD_MESSAGES.CONTENT_MISMATCH,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('rejects a real image whose declared type is a different accepted format', async () => {
    const { storage, service } = build();

    await expect(service.uploadProductImage(file(PNG_BYTES, 'image/jpeg'))).rejects.toMatchObject({
      statusCode: HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
      code: ERROR_CODES.UPLOAD_INVALID_TYPE,
    });
    expect(storage.calls).toHaveLength(0);
  });

  it('rejects a file above the size limit with 413 UPLOAD_TOO_LARGE', async () => {
    const { storage, service } = build();

    await expect(
      service.uploadProductImage({
        buffer: JPEG_BYTES,
        mimetype: 'image/jpeg',
        size: PRODUCT_IMAGE_UPLOAD.MAX_BYTES + 1,
      }),
    ).rejects.toMatchObject({
      statusCode: HTTP_STATUS.PAYLOAD_TOO_LARGE,
      code: ERROR_CODES.UPLOAD_TOO_LARGE,
    });
    expect(storage.calls).toHaveLength(0);
  });
});
