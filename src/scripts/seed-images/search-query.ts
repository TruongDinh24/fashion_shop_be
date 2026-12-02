import {
  SEED_IMAGES_CATEGORY_TERMS,
  SEED_IMAGES_GENDER_TERMS,
  SEED_IMAGES_QUERY_SUFFIX,
  SEED_IMAGES_SLUG_TERMS,
} from '../../constants/seed-images.constants.js';

export interface QuerySubject {
  readonly slug: string;
  readonly categorySlug: string;
  readonly gender: string;
}

function findTerm(subject: QuerySubject): string | undefined {
  const byPrefix = SEED_IMAGES_SLUG_TERMS.find(([prefix]) => subject.slug.startsWith(prefix));
  return byPrefix?.[1] ?? SEED_IMAGES_CATEGORY_TERMS[subject.categorySlug];
}

/**
 * English image-search phrase for a product, e.g. `men's running shoes product photo white
 * background`. `undefined` when neither the slug nor the category is known.
 */
export function buildSearchQuery(subject: QuerySubject): string | undefined {
  const term = findTerm(subject);
  if (term === undefined) {
    return undefined;
  }
  const gender = SEED_IMAGES_GENDER_TERMS[subject.gender] ?? '';
  return [gender, term, SEED_IMAGES_QUERY_SUFFIX].filter((part) => part !== '').join(' ');
}
