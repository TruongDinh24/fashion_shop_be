import type { StorageConfig } from '../../config/env.js';
import { UPLOAD_MESSAGES } from '../../constants/admin-uploads.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ServiceUnavailableError } from '../../lib/errors/http-errors.js';
import { createCloudinaryStorage } from './cloudinary.storage.js';
import type { StorageService } from './storage.types.js';

/**
 * Stand-in used when no credentials are configured: the server still boots and every other
 * API works, while uploads answer 503 STORAGE_NOT_CONFIGURED.
 */
export function createUnconfiguredStorage(): StorageService {
  const notConfigured = (): Promise<never> =>
    Promise.reject(
      new ServiceUnavailableError({
        code: ERROR_CODES.STORAGE_NOT_CONFIGURED,
        message: UPLOAD_MESSAGES.STORAGE_NOT_CONFIGURED,
      }),
    );
  return Object.freeze({ put: notConfigured, remove: notConfigured });
}

/** The Cloudinary store when its credentials are set, otherwise the 503 stand-in. */
export function createStorageFromConfig(config: StorageConfig): StorageService {
  return config.cloudinary === undefined
    ? createUnconfiguredStorage()
    : createCloudinaryStorage(config.cloudinary);
}
