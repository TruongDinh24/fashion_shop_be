/** Constants of `npm run seed:images` (src/scripts/seed-product-images.ts). */
import type { ImageMimeType } from './admin-uploads.constants.js';

export const SEED_IMAGES_ENV = Object.freeze({
  API_URL: 'SEED_API_URL',
  ADMIN_EMAIL: 'ADMIN_EMAIL',
  ADMIN_PASSWORD: 'ADMIN_PASSWORD',
  FORCE: 'SEED_IMAGES_FORCE',
  DRY_RUN: 'SEED_IMAGES_DRY_RUN',
} as const);

export const SEED_IMAGES_DEFAULTS = Object.freeze({
  API_URL: 'http://localhost:3000',
  /** Env flag value that switches a boolean option on. */
  FLAG_ON: '1',
} as const);

export const SEED_IMAGES_LIMITS = Object.freeze({
  /** Images attached to every product. */
  IMAGES_PER_PRODUCT: 2,
  /** Admin list page size (the API caps it at 100). */
  LIST_LIMIT: 100,
  /** A real photo is never smaller than this; filters out icons and tracking pixels. */
  MIN_IMAGE_BYTES: 15 * 1024,
  /** Candidates tried per product before giving up. */
  MAX_CANDIDATES_TRIED: 25,
  DOWNLOAD_TIMEOUT_MS: 15_000,
  SEARCH_TIMEOUT_MS: 20_000,
  UPLOAD_TIMEOUT_MS: 120_000,
  /** Pause between products, to stay polite with Bing and Cloudinary. */
  PAUSE_BETWEEN_PRODUCTS_MS: 800,
  /** Longest alt text kept (the API allows more; this keeps it readable). */
  ALT_MAX: 200,
} as const);

export const SEED_IMAGES_HTTP = Object.freeze({
  USER_AGENT:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  ACCEPT_LANGUAGE: 'en-US,en;q=0.9',
  ACCEPT_IMAGE: 'image/jpeg,image/png,image/webp,*/*;q=0.5',
  JSON: 'application/json',
  BEARER: 'Bearer',
} as const);

export const SEED_IMAGES_BING = Object.freeze({
  SEARCH_URL: 'https://www.bing.com/images/search',
  /** Large photos only, safe search on. */
  FILTER: '+filterui:imagesize-large+filterui:photo-photo',
  SAFE_SEARCH: 'Strict',
  FORM: 'HDRSC2',
  /** Matches the `m` attribute (HTML-escaped JSON) of each result tile. */
  TILE_PATTERN: /class="iusc"[^>]*\sm="([^"]+)"/g,
  HTML_ENTITIES: Object.freeze([
    ['&quot;', '"'],
    ['&amp;', '&'],
    ['&#39;', "'"],
  ] as const),
} as const);

/** File extension used for the multipart filename of each accepted format. */
export const SEED_IMAGES_EXTENSIONS: Readonly<Record<ImageMimeType, string>> = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});

export const SEED_IMAGES_HASH_ALGORITHM = 'sha256';
export const SEED_IMAGES_HASH_ENCODING = 'hex';

/** Stock sites that stamp watermarks across the photo: useless for a shop front. */
export const SEED_IMAGES_BLOCKED_HOSTS: readonly string[] = Object.freeze([
  'alamy.com',
  'dreamstime.com',
  'shutterstock.com',
  'gettyimages.com',
  'istockphoto.com',
  'depositphotos.com',
  '123rf.com',
  'adobe.com',
  'pinterest.com',
  'pinimg.com',
  'facebook.com',
  'fbcdn.net',
  'lookaside.fbsbx.com',
  'tiktok.com',
  'instagram.com',
]);

/** Appended to every search so results look like catalog packshots. */
export const SEED_IMAGES_QUERY_SUFFIX = 'product photo white background';

export const SEED_IMAGES_GENDER_TERMS: Readonly<Record<string, string>> = Object.freeze({
  men: "men's",
  women: "women's",
  kids: 'kids',
  unisex: '',
});

/**
 * Product slug prefix -> English search phrase. First match wins, so the most specific prefix
 * goes first (`quan-short-bong-da` before `quan-short`). Slugs are the Vietnamese ones from
 * the catalog seed.
 */
export const SEED_IMAGES_SLUG_TERMS: readonly (readonly [prefix: string, term: string])[] =
  Object.freeze([
    ['giay-bong-ro', 'basketball shoes'],
    ['giay-bong-da', 'football boots'],
    ['giay-chay-bo', 'running shoes'],
    ['giay-tap-gym', 'gym training shoes'],
    ['ao-thun-chay-bo', 'running t-shirt'],
    ['ao-thun-tap-gym', 'gym t-shirt'],
    ['ao-dau-bong-da', 'football jersey'],
    ['ao-khoac-gio', 'windbreaker jacket'],
    ['ao-khoac', 'sports jacket'],
    ['quan-short-bong-da', 'football shorts'],
    ['quan-short-chay-bo', 'running shorts'],
    ['quan-boi', 'swim trunks'],
    ['quan-legging', 'yoga leggings'],
    ['tui-trong-yoga', 'yoga mat bag'],
    ['balo', 'sports backpack'],
    ['tat-bong-da', 'football socks'],
    ['tat-chay-bo', 'running socks'],
  ]);

/** Fallback when no slug prefix matches: the product's category slug. */
export const SEED_IMAGES_CATEGORY_TERMS: Readonly<Record<string, string>> = Object.freeze({
  'giay-chay-bo': 'running shoes',
  'giay-bong-da': 'football boots',
  'giay-tap-gym': 'gym training shoes',
  'ao-thun-the-thao': 'sports t-shirt',
  'ao-khoac': 'sports jacket',
  'quan-short': 'sports shorts',
  'quan-legging': 'leggings',
  'balo-tui': 'sports bag',
  tat: 'sports socks',
});

/** Host of every Cloudinary delivery URL; a gallery made only of these is already done. */
export const CLOUDINARY_HOST_SUFFIX = 'res.cloudinary.com';

export const SEED_IMAGES_MESSAGES = Object.freeze({
  MISSING_ENV: 'Set ADMIN_EMAIL and ADMIN_PASSWORD (an admin account of the target API)',
  LOGIN_FAILED: 'Login failed',
  REQUEST_FAILED: 'API request failed',
  UPLOAD_COUNT_MISMATCH: 'The API returned a different number of urls than files sent',
  NO_QUERY: 'No search phrase known for this product',
  NOT_ENOUGH_IMAGES: 'Could not download enough valid images',
  SEARCH_FAILED: 'Image search failed',
  SKIPPED_DONE: 'already has Cloudinary images',
  DRY_RUN_NOTE: 'dry run: nothing uploaded or changed',
  SUMMARY_HEADER: 'Summary',
  UNKNOWN_ERROR: 'Unexpected error',
} as const);
