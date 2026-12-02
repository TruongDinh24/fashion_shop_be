import { z } from 'zod';
import {
  SEED_IMAGES_BING,
  SEED_IMAGES_BLOCKED_HOSTS,
  SEED_IMAGES_HTTP,
  SEED_IMAGES_LIMITS,
  SEED_IMAGES_MESSAGES,
} from '../../constants/seed-images.constants.js';

const HTTP_PROTOCOLS: readonly string[] = ['http:', 'https:'];
const FIRST_RESULT = '1';

function decodeEntities(value: string): string {
  return SEED_IMAGES_BING.HTML_ENTITIES.reduce(
    (text, [entity, character]) => text.replaceAll(entity, character),
    value,
  );
}

const tileSchema = z.object({ murl: z.string() });

function readImageUrl(tile: string): string | undefined {
  try {
    const parsed = tileSchema.safeParse(JSON.parse(decodeEntities(tile)));
    return parsed.success ? parsed.data.murl : undefined;
  } catch {
    return undefined;
  }
}

function isUsableUrl(candidate: string): boolean {
  try {
    const { protocol, hostname } = new URL(candidate);
    const blocked = SEED_IMAGES_BLOCKED_HOSTS.some(
      (host) => hostname === host || hostname.endsWith(`.${host}`),
    );
    return HTTP_PROTOCOLS.includes(protocol) && !blocked;
  } catch {
    return false;
  }
}

function buildSearchUrl(query: string): string {
  const url = new URL(SEED_IMAGES_BING.SEARCH_URL);
  url.searchParams.set('q', query);
  url.searchParams.set('form', SEED_IMAGES_BING.FORM);
  url.searchParams.set('first', FIRST_RESULT);
  url.searchParams.set('safeSearch', SEED_IMAGES_BING.SAFE_SEARCH);
  url.searchParams.set('qft', SEED_IMAGES_BING.FILTER);
  return url.toString();
}

/**
 * Scrapes Bing Images for full-size image URLs (the `murl` of each result tile), best match
 * first, without duplicates and without watermarking stock sites.
 * @throws Error when Bing does not answer 2xx
 */
export async function searchImageUrls(query: string): Promise<readonly string[]> {
  const response = await fetch(buildSearchUrl(query), {
    headers: {
      'user-agent': SEED_IMAGES_HTTP.USER_AGENT,
      'accept-language': SEED_IMAGES_HTTP.ACCEPT_LANGUAGE,
    },
    signal: AbortSignal.timeout(SEED_IMAGES_LIMITS.SEARCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${SEED_IMAGES_MESSAGES.SEARCH_FAILED} (${String(response.status)})`);
  }
  const html = await response.text();
  const urls = [...html.matchAll(SEED_IMAGES_BING.TILE_PATTERN)]
    .map((match) => readImageUrl(match[1] ?? ''))
    .filter((url): url is string => url !== undefined && isUsableUrl(url));
  return [...new Set(urls)];
}
