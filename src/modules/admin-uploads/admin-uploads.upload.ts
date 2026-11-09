import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import {
  BATCH_IMAGE_UPLOAD,
  BATCH_UPLOAD_FIELD_NAME,
  IMAGE_MIME_TYPES,
  MULTER_ERROR_CODES,
  PRODUCT_IMAGE_UPLOAD,
  UPLOAD_FIELD_NAME,
  UPLOAD_MESSAGES,
} from '../../constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import {
  BadRequestError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
} from '../../lib/errors/http-errors.js';
import type { AppError } from '../../lib/errors/app-error.js';

/**
 * Multipart parser that keeps up to `maxFiles` images in memory (each capped by `MAX_BYTES`)
 * and hands them to the storage service. The declared Content-Type is screened here; the
 * content itself is verified by the service.
 */
function createImageUpload(maxFiles: number): multer.Multer {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: PRODUCT_IMAGE_UPLOAD.MAX_BYTES,
      files: maxFiles,
      fields: PRODUCT_IMAGE_UPLOAD.MAX_TEXT_FIELDS,
    },
    fileFilter: (_req, file, accept) => {
      if ((IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
        accept(null, true);
        return;
      }
      accept(
        new UnsupportedMediaTypeError({
          code: ERROR_CODES.UPLOAD_INVALID_TYPE,
          message: UPLOAD_MESSAGES.INVALID_TYPE,
        }),
      );
    },
  });
}

/** Parses the multipart body and exposes ONE file (field `file`) as `req.file`. */
export const parseImageUpload: RequestHandler = createImageUpload(
  PRODUCT_IMAGE_UPLOAD.MAX_FILES,
).single(UPLOAD_FIELD_NAME);

/**
 * Parses the multipart body and exposes the files (field `files`) as `req.files`. The file
 * count is capped by the multer `files` limit (not by `array(…, maxCount)`) so that going over
 * it is reported as LIMIT_FILE_COUNT, distinct from a file under the wrong field name.
 */
export const parseImageBatchUpload: RequestHandler = createImageUpload(
  BATCH_IMAGE_UPLOAD.MAX_FILES,
).array(BATCH_UPLOAD_FIELD_NAME);

function fromBatchMulterError(error: MulterError): AppError {
  switch (error.code) {
    case MULTER_ERROR_CODES.FILE_COUNT:
      return new BadRequestError({
        code: ERROR_CODES.UPLOAD_TOO_MANY_FILES,
        message: UPLOAD_MESSAGES.TOO_MANY_FILES,
        cause: error,
      });
    case MULTER_ERROR_CODES.UNEXPECTED_FILE:
      return new BadRequestError({
        code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
        message: UPLOAD_MESSAGES.UNEXPECTED_FILES,
        cause: error,
      });
    default:
      return fromMulterError(error);
  }
}

function fromMulterError(error: MulterError): AppError {
  switch (error.code) {
    case MULTER_ERROR_CODES.FILE_TOO_LARGE:
      return new PayloadTooLargeError({
        code: ERROR_CODES.UPLOAD_TOO_LARGE,
        message: UPLOAD_MESSAGES.TOO_LARGE,
        cause: error,
      });
    case MULTER_ERROR_CODES.FILE_COUNT:
    case MULTER_ERROR_CODES.UNEXPECTED_FILE:
      return new BadRequestError({ message: UPLOAD_MESSAGES.UNEXPECTED_FILE, cause: error });
    default:
      return new BadRequestError({ cause: error });
  }
}

/**
 * Turns multer failures into the API error contract (the error handler would otherwise
 * report them as 500). Anything that is not a MulterError passes through unchanged.
 */
export const mapUploadErrors: ErrorRequestHandler = (error, _req, _res, next) => {
  next(error instanceof MulterError ? fromMulterError(error) : error);
};

/** Same as `mapUploadErrors`, with the batch endpoint's own codes for count and field. */
export const mapBatchUploadErrors: ErrorRequestHandler = (error, _req, _res, next) => {
  next(error instanceof MulterError ? fromBatchMulterError(error) : error);
};
