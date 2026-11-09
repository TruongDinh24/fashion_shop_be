import { SLUG_RULES } from '../constants/admin-products.constants.js';

/**
 * URL-safe slug: accents stripped (đ -> d), lower-cased, runs of anything other than
 * [a-z0-9] collapsed to a single dash. Returns '' when nothing usable remains.
 */
export function slugify(text: string): string {
  return text
    .normalize(SLUG_RULES.NORMALIZATION_FORM)
    .replace(SLUG_RULES.COMBINING_MARKS, '')
    .replace(SLUG_RULES.STROKE_D, SLUG_RULES.PLAIN_D)
    .toLowerCase()
    .replace(SLUG_RULES.NON_ALPHANUMERIC_RUN, SLUG_RULES.SEPARATOR)
    .replace(SLUG_RULES.EDGE_SEPARATORS, '');
}

/** `base` if free, otherwise the first of `base-2`, `base-3`, ... that is not in `taken`. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) {
    return base;
  }
  let suffix: number = SLUG_RULES.FIRST_SUFFIX;
  while (taken.has(`${base}${SLUG_RULES.SEPARATOR}${String(suffix)}`)) {
    suffix += 1;
  }
  return `${base}${SLUG_RULES.SEPARATOR}${String(suffix)}`;
}
