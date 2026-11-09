export type { Queryable } from '../admin-products/admin-products.types.js';

export interface NameSlug {
  readonly name: string;
  readonly slug: string;
}

/** Raw editing view of a translated entity: the default language and the optional second one. */
export interface NameSlugTranslations {
  readonly vi: NameSlug;
  readonly en: NameSlug | null;
}
