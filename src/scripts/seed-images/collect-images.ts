import { SEED_IMAGES_LIMITS } from '../../constants/seed-images.constants.js';
import { downloadImage, type DownloadedImage } from './image-download.js';
import { searchImageUrls } from './image-search.js';

/** Source urls and content hashes already given to a product, so no picture is used twice. */
export interface UsedImages {
  readonly urls: Set<string>;
  readonly hashes: Set<string>;
}

export function createUsedImages(): UsedImages {
  return { urls: new Set<string>(), hashes: new Set<string>() };
}

function isFresh(url: string, used: UsedImages): boolean {
  return !used.urls.has(url);
}

/**
 * Searches `query` and downloads results, best first, until `wanted` valid and not yet used
 * images are found or the candidate budget runs out. Marks what it returns as used.
 * Returns fewer than `wanted` images when the search ran dry.
 */
export async function collectImages(
  query: string,
  wanted: number,
  used: UsedImages,
): Promise<readonly DownloadedImage[]> {
  const candidates = (await searchImageUrls(query))
    .filter((url) => isFresh(url, used))
    .slice(0, SEED_IMAGES_LIMITS.MAX_CANDIDATES_TRIED);

  const found: DownloadedImage[] = [];
  for (const url of candidates) {
    if (found.length >= wanted) {
      break;
    }
    const image = await downloadImage(url);
    used.urls.add(url);
    if (image !== undefined && !used.hashes.has(image.hash)) {
      used.hashes.add(image.hash);
      found.push(image);
    }
  }
  return found;
}
