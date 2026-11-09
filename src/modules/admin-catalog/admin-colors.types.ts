export interface ColorLabels {
  readonly vi: string;
  readonly en: string | null;
}

export interface AdminColorView {
  /** Stable, language-neutral key that variants refer to. */
  readonly code: string;
  /** `#RRGGBB`, or `null` when the color has no swatch. */
  readonly hex: string | null;
  readonly labels: ColorLabels;
  /** Product variants that use this color. */
  readonly variantCount: number;
  readonly createdAt: Date;
}
