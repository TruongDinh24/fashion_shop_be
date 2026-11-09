import type { NameSlugTranslations } from './admin-catalog.types.js';

export interface AdminSportView {
  readonly id: string;
  readonly translations: NameSlugTranslations;
  /** Products of any status linked to this sport. */
  readonly productCount: number;
  readonly createdAt: Date;
}
