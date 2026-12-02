/**
 * Gives every product at least two real photos: searches the web (Bing Images) for each product,
 * downloads the best matches, uploads them through the admin batch upload API (Cloudinary) and
 * replaces the product's gallery with the returned URLs.
 *
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed:images
 *
 * Needs a running API with Cloudinary configured and an admin account. Products whose gallery is
 * already made only of Cloudinary images are skipped (SEED_IMAGES_FORCE=1 redoes them);
 * SEED_IMAGES_DRY_RUN=1 searches and downloads but uploads and changes nothing; SEED_API_URL
 * points it at another API. Pictures come from the open web, so check their licenses before
 * using them outside a demo.
 */
import { EXIT_CODES } from '../constants/app.constants.js';
import {
  CLOUDINARY_HOST_SUFFIX,
  SEED_IMAGES_DEFAULTS,
  SEED_IMAGES_ENV,
  SEED_IMAGES_EXTENSIONS,
  SEED_IMAGES_LIMITS,
  SEED_IMAGES_MESSAGES,
} from '../constants/seed-images.constants.js';
import {
  createSeedApiClient,
  type AdminProductItem,
  type GalleryImage,
  type SeedApiClient,
  type UploadFile,
} from './seed-images/api-client.js';
import { collectImages, createUsedImages, type UsedImages } from './seed-images/collect-images.js';
import { buildSearchQuery } from './seed-images/search-query.js';

type Outcome = 'done' | 'skipped' | 'failed';

interface RunOptions {
  readonly token: string;
  readonly force: boolean;
  readonly dryRun: boolean;
}

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

function isCloudinaryUrl(url: string): boolean {
  try {
    return new URL(url).hostname === CLOUDINARY_HOST_SUFFIX;
  } catch {
    return false;
  }
}

function isAlreadySeeded(urls: readonly string[]): boolean {
  return urls.length >= SEED_IMAGES_LIMITS.IMAGES_PER_PRODUCT && urls.every(isCloudinaryUrl);
}

function toUploadFiles(
  product: AdminProductItem,
  images: Awaited<ReturnType<typeof collectImages>>,
): readonly UploadFile[] {
  return images.map((image, index) => ({
    filename: `${product.slug}-${String(index + 1)}.${SEED_IMAGES_EXTENSIONS[image.mimeType]}`,
    mimeType: image.mimeType,
    bytes: image.bytes,
  }));
}

function toGallery(product: AdminProductItem, urls: readonly string[]): readonly GalleryImage[] {
  return urls.map((url, position) => ({
    url,
    alt: product.name.slice(0, SEED_IMAGES_LIMITS.ALT_MAX),
    position,
  }));
}

async function seedProduct(
  api: SeedApiClient,
  product: AdminProductItem,
  options: RunOptions,
  used: UsedImages,
): Promise<Outcome> {
  const current = await api.getImageUrls(options.token, product.id);
  if (!options.force && isAlreadySeeded(current)) {
    log(`SKIP  ${product.slug}: ${SEED_IMAGES_MESSAGES.SKIPPED_DONE}`);
    return 'skipped';
  }
  const query = buildSearchQuery({
    slug: product.slug,
    categorySlug: product.category.slug,
    gender: product.gender,
  });
  if (query === undefined) {
    log(`FAIL  ${product.slug}: ${SEED_IMAGES_MESSAGES.NO_QUERY}`);
    return 'failed';
  }
  const images = await collectImages(query, SEED_IMAGES_LIMITS.IMAGES_PER_PRODUCT, used);
  if (images.length < SEED_IMAGES_LIMITS.IMAGES_PER_PRODUCT) {
    log(`FAIL  ${product.slug}: ${SEED_IMAGES_MESSAGES.NOT_ENOUGH_IMAGES} ("${query}")`);
    return 'failed';
  }
  if (options.dryRun) {
    log(`DRY   ${product.slug}: ${images.map((image) => image.sourceUrl).join(' | ')}`);
    return 'skipped';
  }
  const urls = await api.uploadImages(options.token, toUploadFiles(product, images));
  await api.replaceImages(options.token, product.id, toGallery(product, urls));
  log(`OK    ${product.slug}: ${urls.join(' ')}`);
  return 'done';
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function main(): Promise<number> {
  const email = process.env[SEED_IMAGES_ENV.ADMIN_EMAIL];
  const password = process.env[SEED_IMAGES_ENV.ADMIN_PASSWORD];
  if (email === undefined || password === undefined) {
    process.stderr.write(`${SEED_IMAGES_MESSAGES.MISSING_ENV}\n`);
    return EXIT_CODES.FAILURE;
  }
  const api = createSeedApiClient(
    process.env[SEED_IMAGES_ENV.API_URL] ?? SEED_IMAGES_DEFAULTS.API_URL,
  );
  const options: RunOptions = {
    token: await api.login(email, password),
    force: process.env[SEED_IMAGES_ENV.FORCE] === SEED_IMAGES_DEFAULTS.FLAG_ON,
    dryRun: process.env[SEED_IMAGES_ENV.DRY_RUN] === SEED_IMAGES_DEFAULTS.FLAG_ON,
  };
  if (options.dryRun) {
    log(SEED_IMAGES_MESSAGES.DRY_RUN_NOTE);
  }

  const products = await api.listProducts(options.token);
  const used = createUsedImages();
  const counts: Record<Outcome, number> = { done: 0, skipped: 0, failed: 0 };
  for (const product of products) {
    let outcome: Outcome;
    try {
      outcome = await seedProduct(api, product, options, used);
    } catch (error) {
      outcome = 'failed';
      log(
        `FAIL  ${product.slug}: ${error instanceof Error ? error.message : SEED_IMAGES_MESSAGES.UNKNOWN_ERROR}`,
      );
    }
    counts[outcome] += 1;
    await pause(SEED_IMAGES_LIMITS.PAUSE_BETWEEN_PRODUCTS_MS);
  }

  log(
    `${SEED_IMAGES_MESSAGES.SUMMARY_HEADER}: ${String(counts.done)} done, ` +
      `${String(counts.skipped)} skipped, ${String(counts.failed)} failed ` +
      `of ${String(products.length)}`,
  );
  return counts.failed === 0 ? EXIT_CODES.SUCCESS : EXIT_CODES.FAILURE;
}

try {
  process.exitCode = await main();
} catch (error) {
  const message = error instanceof Error ? error.message : SEED_IMAGES_MESSAGES.UNKNOWN_ERROR;
  process.stderr.write(`${message}\n`);
  process.exitCode = EXIT_CODES.FAILURE;
}
