export interface AdminBrandView {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  /** Products of any status that carry this brand. */
  readonly productCount: number;
  readonly createdAt: Date;
}
