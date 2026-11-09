import type { ImageMimeType } from '../../constants/admin-uploads.constants.js';

/** Where and how a file is stored. */
export interface StoragePutOptions {
  /** Folder (prefix) inside the store. */
  readonly folder: string;
  /** Server-generated name; never derived from the client's file name. */
  readonly publicId: string;
  readonly mimeType: ImageMimeType;
}

export interface StoredFile {
  /** Absolute https URL the image can be served from. */
  readonly url: string;
}

/** Identifies a stored file: the same folder and public id that were given to `put`. */
export interface StorageRemoveOptions {
  readonly folder: string;
  readonly publicId: string;
}

/** Image store behind the upload API (Cloudinary today); injected so tests use a fake. */
export interface StorageService {
  put(buffer: Buffer, options: StoragePutOptions): Promise<StoredFile>;
  /** Deletes a stored file; used to clean up after a failed batch. */
  remove(options: StorageRemoveOptions): Promise<void>;
}
