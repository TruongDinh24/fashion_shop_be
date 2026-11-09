import { v2 as cloudinary } from 'cloudinary';
import type { CloudinaryConfig } from '../../config/env.js';
import { CLOUDINARY_UPLOAD, UPLOAD_MESSAGES } from '../../constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ServiceUnavailableError } from '../../lib/errors/http-errors.js';
import type {
  StoragePutOptions,
  StorageRemoveOptions,
  StorageService,
  StoredFile,
} from './storage.types.js';

function uploadFailed(reason: string | undefined): ServiceUnavailableError {
  return new ServiceUnavailableError({
    code: ERROR_CODES.STORAGE_UPLOAD_FAILED,
    message: UPLOAD_MESSAGES.STORAGE_UPLOAD_FAILED,
    cause: new Error(reason ?? UPLOAD_MESSAGES.CLOUDINARY_NO_RESULT),
  });
}

/**
 * StorageService backed by Cloudinary (`upload_stream`, so the buffer is streamed, never
 * written to disk). The SDK keeps its credentials in module-level state, so this is the one
 * place that sets them. The stored name is `<folder>/<publicId>`; Cloudinary adds the
 * extension of the real format to the delivery URL it returns.
 */
export function createCloudinaryStorage(config: CloudinaryConfig): StorageService {
  cloudinary.config({
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    api_secret: config.apiSecret,
    secure: CLOUDINARY_UPLOAD.SECURE,
  });

  return Object.freeze({
    put: (buffer: Buffer, options: StoragePutOptions): Promise<StoredFile> =>
      new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: options.folder,
            public_id: options.publicId,
            resource_type: CLOUDINARY_UPLOAD.RESOURCE_TYPE,
            overwrite: CLOUDINARY_UPLOAD.OVERWRITE,
          },
          (error, result) => {
            if (error !== undefined || result === undefined) {
              reject(uploadFailed(error?.message));
              return;
            }
            resolve({ url: result.secure_url });
          },
        );
        stream.on('error', (streamError: Error) => {
          reject(uploadFailed(streamError.message));
        });
        stream.end(buffer);
      }),
    remove: async (options: StorageRemoveOptions): Promise<void> => {
      await cloudinary.uploader.destroy(`${options.folder}/${options.publicId}`, {
        resource_type: CLOUDINARY_UPLOAD.RESOURCE_TYPE,
        invalidate: CLOUDINARY_UPLOAD.INVALIDATE,
      });
    },
  });
}
