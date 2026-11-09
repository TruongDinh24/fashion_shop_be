import {
  IMAGE_MIME_TYPES,
  IMAGE_SIGNATURES,
  type ImageMimeType,
  type SignatureSegment,
} from '../../constants/admin-uploads.constants.js';

function matchesSegment(content: Uint8Array, segment: SignatureSegment): boolean {
  return segment.bytes.every((byte, index) => content[segment.offset + index] === byte);
}

/**
 * Identify an accepted image format from the file's magic bytes, ignoring whatever the client
 * claimed. Returns `undefined` for anything else (including an empty or truncated file).
 */
export function detectImageType(content: Uint8Array): ImageMimeType | undefined {
  return IMAGE_MIME_TYPES.find((mimeType) =>
    IMAGE_SIGNATURES[mimeType].every((segment) => matchesSegment(content, segment)),
  );
}
