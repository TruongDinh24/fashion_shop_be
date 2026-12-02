export interface AdminCategoryView {
  readonly id: string;
  /** `null` for a top-level category. */
  readonly parentId: string | null;
  readonly name: string;
  readonly slug: string;
  readonly sortOrder: number;
  /** Products of any status filed directly under this category. */
  readonly productCount: number;
  /** Direct sub-categories. */
  readonly childCount: number;
  readonly createdAt: Date;
}
