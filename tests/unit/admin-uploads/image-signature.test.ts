import { describe, expect, it } from 'vitest';
import { detectImageType } from '../../../src/modules/admin-uploads/image-signature.js';
import {
  IMAGE_FIXTURES,
  JPEG_BYTES,
  SCRIPT_BYTES,
  WEBP_BYTES,
} from '../../helpers/image-fixtures.js';

describe('detectImageType', () => {
  it.each(IMAGE_FIXTURES)('recognizes %s from its magic bytes', (mimeType, bytes) => {
    expect(detectImageType(bytes)).toBe(mimeType);
  });

  it('returns undefined for content that is not an accepted image', () => {
    expect(detectImageType(SCRIPT_BYTES)).toBeUndefined();
  });

  it('returns undefined for an empty buffer', () => {
    expect(detectImageType(Buffer.alloc(0))).toBeUndefined();
  });

  it('returns undefined for a buffer shorter than the signature', () => {
    expect(detectImageType(JPEG_BYTES.subarray(0, 2))).toBeUndefined();
  });

  it('requires every WebP segment: RIFF without WEBP is not an image', () => {
    const riffWave = Buffer.from(WEBP_BYTES);
    riffWave.write('WAVE', 8, 'ascii');

    expect(detectImageType(riffWave)).toBeUndefined();
  });
});
