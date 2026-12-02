import { createHash } from 'node:crypto';
import {
  PRODUCT_IMAGE_UPLOAD,
  type ImageMimeType,
} from '../../constants/admin-uploads.constants.js';
import {
  SEED_IMAGES_HASH_ALGORITHM,
  SEED_IMAGES_HASH_ENCODING,
  SEED_IMAGES_HTTP,
  SEED_IMAGES_LIMITS,
} from '../../constants/seed-images.constants.js';
import { detectImageType } from '../../modules/admin-uploads/image-signature.js';

export interface DownloadedImage {
  readonly sourceUrl: string;
  readonly mimeType: ImageMimeType;
  readonly bytes: Uint8Array;
  /** Content hash, to spot the same picture served from two different URLs. */
  readonly hash: string;
}

function isAcceptableSize(size: number): boolean {
  return size >= SEED_IMAGES_LIMITS.MIN_IMAGE_BYTES && size <= PRODUCT_IMAGE_UPLOAD.MAX_BYTES;
}

/**
 * Downloads one candidate and checks it would pass the upload API: real JPEG/PNG/WebP (by magic
 * bytes, not by the server's claim) and between the minimum and maximum size.
 * Resolves `undefined` for any candidate that is dead, slow, blocked or not a usable photo:
 * most search hits are, so a bad one is expected and the caller simply tries the next.
 */
export async function downloadImage(sourceUrl: string): Promise<DownloadedImage | undefined> {
  try {
    const response = await fetch(sourceUrl, {
      headers: {
        'user-agent': SEED_IMAGES_HTTP.USER_AGENT,
        accept: SEED_IMAGES_HTTP.ACCEPT_IMAGE,
      },
      signal: AbortSignal.timeout(SEED_IMAGES_LIMITS.DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok) {
      return undefined;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const mimeType = detectImageType(bytes);
    if (mimeType === undefined || !isAcceptableSize(bytes.byteLength)) {
      return undefined;
    }
    const hash = createHash(SEED_IMAGES_HASH_ALGORITHM)
      .update(bytes)
      .digest(SEED_IMAGES_HASH_ENCODING);
    return { sourceUrl, mimeType, bytes, hash };
  } catch {
    return undefined;
  }
}
