/** Tiny byte sequences with the magic bytes of each accepted image format, plus a fake store. */
import {
  PRODUCT_IMAGE_UPLOAD,
  UPLOAD_MESSAGES,
  type ImageMimeType,
} from '../../src/constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { ServiceUnavailableError } from '../../src/lib/errors/http-errors.js';
import type {
  StoragePutOptions,
  StorageRemoveOptions,
  StorageService,
  StoredFile,
} from '../../src/modules/admin-uploads/storage.types.js';

const PADDING_BYTES = 16;

export const JPEG_BYTES = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(PADDING_BYTES),
]);

export const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(PADDING_BYTES),
]);

export const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.alloc(PADDING_BYTES),
]);

/** A PHP-looking payload that a client could label as an image. */
export const SCRIPT_BYTES = Buffer.from('<?php echo "not an image"; ?>', 'utf8');

export const IMAGE_FIXTURES: readonly (readonly [ImageMimeType, Buffer, string])[] = [
  ['image/jpeg', JPEG_BYTES, 'photo.jpg'],
  ['image/png', PNG_BYTES, 'photo.png'],
  ['image/webp', WEBP_BYTES, 'photo.webp'],
];

/** One more byte than the upload limit, with a valid JPEG header. */
export function oversizedJpeg(): Buffer {
  return Buffer.concat([JPEG_BYTES, Buffer.alloc(PRODUCT_IMAGE_UPLOAD.MAX_BYTES)]);
}

export const FAKE_STORAGE_BASE_URL = 'https://res.cloudinary.com/test-cloud/image/upload';

export interface PutCall {
  readonly buffer: Buffer;
  readonly options: StoragePutOptions;
}

export interface FakeStorage extends StorageService {
  readonly calls: readonly PutCall[];
  /** Every `remove` that was requested. */
  readonly removed: readonly StorageRemoveOptions[];
  /** Highest number of `put` calls that were in flight at the same time. */
  readonly maxInFlight: number;
}

export interface FakeStorageOptions {
  /** 0-based indexes of the `put` calls (in call order) that must fail. */
  readonly failPutAt?: readonly number[];
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

function putFailed(): ServiceUnavailableError {
  return new ServiceUnavailableError({
    code: ERROR_CODES.STORAGE_UPLOAD_FAILED,
    message: UPLOAD_MESSAGES.STORAGE_UPLOAD_FAILED,
  });
}

/** In-memory StorageService that records every call and never touches the network. */
export function createFakeStorage(options: FakeStorageOptions = {}): FakeStorage {
  const calls: PutCall[] = [];
  const removed: StorageRemoveOptions[] = [];
  const failAt = new Set(options.failPutAt ?? []);
  let inFlight = 0;
  let maxInFlight = 0;

  return {
    calls,
    removed,
    get maxInFlight(): number {
      return maxInFlight;
    },
    async put(buffer: Buffer, putOptions: StoragePutOptions): Promise<StoredFile> {
      const callIndex = calls.length;
      calls.push({ buffer, options: putOptions });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await nextTick();
      inFlight -= 1;
      if (failAt.has(callIndex)) {
        throw putFailed();
      }
      return { url: `${FAKE_STORAGE_BASE_URL}/${putOptions.folder}/${putOptions.publicId}` };
    },
    remove(removeOptions: StorageRemoveOptions): Promise<void> {
      removed.push(removeOptions);
      return Promise.resolve();
    },
  };
}
