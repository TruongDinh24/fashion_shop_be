import type { NameSlugTranslations } from './admin-catalog.types.js';

export interface AdminCategoryView {
  readonly id: string;
  /** `null` for a top-level category. */
  readonly parentId: string | null;
  readonly sortOrder: number;
  readonly translations: NameSlugTranslations;
  /** Products of any status filed directly under this category. */
  readonly productCount: number;
  /** Direct sub-categories. */
  readonly childCount: number;
  readonly createdAt: Date;
}
