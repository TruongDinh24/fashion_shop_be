/** Constants of the admin image upload API (POST /admin/uploads/product-images). */

import { ADMIN_PRODUCT_LIMITS } from './admin-products.constants.js';

/** Multipart field that carries the file. */
export const UPLOAD_FIELD_NAME = 'file';

/** Multipart field that carries the files of a batch upload. */
export const BATCH_UPLOAD_FIELD_NAME = 'files';

/** Batch upload (POST /admin/uploads/product-images/batch). */
export const BATCH_IMAGE_UPLOAD = Object.freeze({
  /** A batch can never exceed the gallery size of one product. */
  MAX_FILES: ADMIN_PRODUCT_LIMITS.MAX_IMAGES,
  /** Uploads to the store that run at the same time. */
  CONCURRENCY: 4,
} as const);

export const PRODUCT_IMAGE_UPLOAD = Object.freeze({
  /** 5 MiB. */
  MAX_BYTES: 5 * 1024 * 1024,
  MAX_FILES: 1,
  /** Text fields that may ride along with the file (none are read today). */
  MAX_TEXT_FIELDS: 5,
  /** Cloudinary folder every product image is stored in. */
  FOLDER: 'fashionshop/products',
} as const);

/** Image formats accepted for upload. */
export const IMAGE_MIME_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp'] as const);
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/** A run of bytes that must appear at `offset` of the file. */
export interface SignatureSegment {
  readonly offset: number;
  readonly bytes: readonly number[];
}

/**
 * Magic bytes of each accepted format; every segment of a format must match. The client's
 * `Content-Type` is only a claim, the real format is read from the content.
 */
export const IMAGE_SIGNATURES: Readonly<Record<ImageMimeType, readonly SignatureSegment[]>> =
  Object.freeze({
    'image/jpeg': [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }],
    'image/png': [{ offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
    /** `RIFF` ... `WEBP` (bytes 4-7 hold the chunk size). */
    'image/webp': [
      { offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
      { offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
    ],
  });

/** Cloudinary upload settings. */
export const CLOUDINARY_UPLOAD = Object.freeze({
  RESOURCE_TYPE: 'image',
  OVERWRITE: false,
  SECURE: true,
  /** Also purge the CDN copy of a removed image. */
  INVALIDATE: true,
} as const);

/** `MulterError.code` values that are translated into API errors. */
export const MULTER_ERROR_CODES = Object.freeze({
  FILE_TOO_LARGE: 'LIMIT_FILE_SIZE',
  FILE_COUNT: 'LIMIT_FILE_COUNT',
  UNEXPECTED_FILE: 'LIMIT_UNEXPECTED_FILE',
} as const);

export const UPLOAD_MESSAGES = Object.freeze({
  FILE_REQUIRED: 'Send one image as multipart/form-data in the "file" field',
  TOO_LARGE: 'The image is larger than the allowed size',
  INVALID_TYPE: 'Only JPEG, PNG and WebP images are accepted',
  CONTENT_MISMATCH: 'The file content does not match an accepted image format',
  UNEXPECTED_FILE: 'Send exactly one file, in the "file" field',
  FILES_REQUIRED: 'Send one or more images as multipart/form-data in the "files" field',
  UNEXPECTED_FILES: 'Send the images only in the "files" field',
  TOO_MANY_FILES: 'Too many images in one request',
  STORAGE_NOT_CONFIGURED: 'Image storage is not configured on this server',
  STORAGE_UPLOAD_FAILED: 'The image could not be stored, please try again later',
  CLOUDINARY_NO_RESULT: 'Cloudinary returned no result',
} as const);

export const UPLOAD_ENV_MESSAGES = Object.freeze({
  CLOUDINARY_PARTIAL:
    'Set all of CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET, or none of them',
} as const);
