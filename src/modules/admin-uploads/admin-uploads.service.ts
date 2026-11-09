import { randomUUID } from 'node:crypto';
import {
  BATCH_IMAGE_UPLOAD,
  IMAGE_MIME_TYPES,
  PRODUCT_IMAGE_UPLOAD,
  UPLOAD_MESSAGES,
  type ImageMimeType,
} from '../../constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { LOG_MESSAGES } from '../../constants/error-messages.constants.js';
import { settleWithConcurrency } from '../../lib/concurrency.js';
import {
  BadRequestError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
} from '../../lib/errors/http-errors.js';
import { detectImageType } from './image-signature.js';
import type { StorageService, StoredFile } from './storage.types.js';

/** The part of a multer file the service needs. */
export interface UploadedImage {
  readonly buffer: Buffer;
  /** Content-Type claimed by the client. */
  readonly mimetype: string;
  readonly size: number;
}

/** The slice of the app logger the service uses. */
export interface UploadLogger {
  warn(context: object, message: string): void;
}

export interface AdminUploadsServiceDependencies {
  readonly storage: StorageService;
  /** Receives a warning when cleaning up after a failed batch does not work. */
  readonly logger?: UploadLogger;
  /** Source of the stored file name; defaults to a random UUID. */
  readonly generateId?: () => string;
}

/** The store-side name of an uploaded image (needed to remove it again). */
interface UploadedName {
  readonly publicId: string;
}

/** An image that passed validation, with the name it will be stored under. */
interface UploadTarget {
  readonly image: ValidImage;
  readonly publicId: string;
}

export interface AdminUploadsService {
  /**
   * Validate and store one product image.
   * @throws BadRequestError (UPLOAD_FILE_REQUIRED) when no (or an empty) file was sent
   * @throws PayloadTooLargeError (UPLOAD_TOO_LARGE) above the size limit
   * @throws UnsupportedMediaTypeError (UPLOAD_INVALID_TYPE) for a type outside the whitelist
   *         or content that is not the format the client claimed
   */
  uploadProductImage(file: UploadedImage | undefined): Promise<StoredFile>;

  /**
   * Validate ALL files first, then store them (a few at a time). The result keeps the order of
   * `files`. The store cannot do all-or-nothing, so when one upload fails the ones that
   * already succeeded are removed (best effort) and the failure is rethrown.
   * @throws BadRequestError (UPLOAD_FILE_REQUIRED) for an empty batch
   * @throws BadRequestError (UPLOAD_TOO_MANY_FILES) above `BATCH_IMAGE_UPLOAD.MAX_FILES`
   * @throws the same size/type errors as `uploadProductImage` for any invalid file
   * @throws the storage error (503 STORAGE_UPLOAD_FAILED) when an upload fails
   */
  uploadProductImages(files: readonly UploadedImage[]): Promise<readonly StoredFile[]>;
}

function isAcceptedMimeType(mimeType: string): mimeType is ImageMimeType {
  return (IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

function invalidType(message: string): UnsupportedMediaTypeError {
  return new UnsupportedMediaTypeError({ code: ERROR_CODES.UPLOAD_INVALID_TYPE, message });
}

type ValidImage = UploadedImage & { readonly mimetype: ImageMimeType };

/** Checks the file and returns it with the format read from its content. */
function validateImage(file: UploadedImage | undefined): ValidImage {
  if (file === undefined || file.size === 0 || file.buffer.length === 0) {
    throw new BadRequestError({
      code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
      message: UPLOAD_MESSAGES.FILE_REQUIRED,
    });
  }
  if (file.size > PRODUCT_IMAGE_UPLOAD.MAX_BYTES) {
    throw new PayloadTooLargeError({
      code: ERROR_CODES.UPLOAD_TOO_LARGE,
      message: UPLOAD_MESSAGES.TOO_LARGE,
    });
  }
  if (!isAcceptedMimeType(file.mimetype)) {
    throw invalidType(UPLOAD_MESSAGES.INVALID_TYPE);
  }
  if (detectImageType(file.buffer) !== file.mimetype) {
    throw invalidType(UPLOAD_MESSAGES.CONTENT_MISMATCH);
  }
  return { ...file, mimetype: file.mimetype };
}

function validateBatch(files: readonly UploadedImage[]): readonly ValidImage[] {
  if (files.length === 0) {
    throw new BadRequestError({
      code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
      message: UPLOAD_MESSAGES.FILES_REQUIRED,
    });
  }
  if (files.length > BATCH_IMAGE_UPLOAD.MAX_FILES) {
    throw new BadRequestError({
      code: ERROR_CODES.UPLOAD_TOO_MANY_FILES,
      message: UPLOAD_MESSAGES.TOO_MANY_FILES,
    });
  }
  return files.map((file) => validateImage(file));
}

export function createAdminUploadsService(
  deps: AdminUploadsServiceDependencies,
): AdminUploadsService {
  const generateId = deps.generateId ?? randomUUID;

  const store = async ({ image, publicId }: UploadTarget): Promise<StoredFile & UploadedName> => {
    const stored = await deps.storage.put(image.buffer, {
      folder: PRODUCT_IMAGE_UPLOAD.FOLDER,
      publicId,
      mimeType: image.mimetype,
    });
    return { ...stored, publicId };
  };

  /** Best effort: a file that cannot be removed is logged, never allowed to hide the failure. */
  const removeStored = async (publicIds: readonly string[]): Promise<void> => {
    const outcomes = await Promise.allSettled(
      publicIds.map((publicId) =>
        deps.storage.remove({ folder: PRODUCT_IMAGE_UPLOAD.FOLDER, publicId }),
      ),
    );
    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'rejected') {
        deps.logger?.warn(
          { publicId: publicIds[index], err: outcome.reason as Error },
          LOG_MESSAGES.UPLOAD_CLEANUP_FAILED,
        );
      }
    });
  };

  const service: AdminUploadsService = {
    uploadProductImage: async (file) => {
      const stored = await store({ image: validateImage(file), publicId: generateId() });
      return { url: stored.url };
    },

    uploadProductImages: async (files) => {
      const targets = validateBatch(files).map((image): UploadTarget => ({
        image,
        publicId: generateId(),
      }));
      const outcomes = await settleWithConcurrency(targets, BATCH_IMAGE_UPLOAD.CONCURRENCY, store);

      const failure = outcomes.find((outcome) => outcome.status === 'rejected');
      if (failure !== undefined) {
        const succeeded = outcomes.filter((outcome) => outcome.status === 'fulfilled');
        await removeStored(succeeded.map((outcome) => outcome.value.publicId));
        throw failure.reason;
      }
      return outcomes.flatMap((outcome) =>
        outcome.status === 'fulfilled' ? [{ url: outcome.value.url }] : [],
      );
    },
  };

  return Object.freeze(service);
}
