import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import {
  IMPORT_FIELD_NAME,
  IMPORT_LIMITS,
  IMPORT_MESSAGES,
  XLSX_MIME_TYPES,
} from '../../constants/admin-product-import.constants.js';
import { MULTER_ERROR_CODES } from '../../constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import type { AppError } from '../../lib/errors/app-error.js';
import {
  BadRequestError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
} from '../../lib/errors/http-errors.js';

/**
 * Multipart parser that keeps ONE workbook (field `file`) in memory as `req.file`. The declared
 * Content-Type is only screened here; the content is verified by the service.
 */
export const parseImportUpload: RequestHandler = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: IMPORT_LIMITS.MAX_FILE_BYTES,
    files: IMPORT_LIMITS.MAX_FILES,
    fields: IMPORT_LIMITS.MAX_TEXT_FIELDS,
  },
  fileFilter: (_req, file, accept) => {
    if ((XLSX_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      accept(null, true);
      return;
    }
    accept(
      new UnsupportedMediaTypeError({
        code: ERROR_CODES.IMPORT_INVALID_FILE,
        message: IMPORT_MESSAGES.INVALID_FILE,
      }),
    );
  },
}).single(IMPORT_FIELD_NAME);

function fromMulterError(error: MulterError): AppError {
  switch (error.code) {
    case MULTER_ERROR_CODES.FILE_TOO_LARGE:
      return new PayloadTooLargeError({
        code: ERROR_CODES.UPLOAD_TOO_LARGE,
        message: IMPORT_MESSAGES.TOO_LARGE,
        cause: error,
      });
    case MULTER_ERROR_CODES.FILE_COUNT:
    case MULTER_ERROR_CODES.UNEXPECTED_FILE:
      return new BadRequestError({
        code: ERROR_CODES.UPLOAD_FILE_REQUIRED,
        message: IMPORT_MESSAGES.UNEXPECTED_FILE,
        cause: error,
      });
    default:
      return new BadRequestError({ cause: error });
  }
}

/** Turns multer failures into the API error contract; other errors pass through unchanged. */
export const mapImportUploadErrors: ErrorRequestHandler = (error, _req, _res, next) => {
  next(error instanceof MulterError ? fromMulterError(error) : error);
};
