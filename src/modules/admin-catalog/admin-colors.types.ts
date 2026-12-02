export interface AdminColorView {
  /** Stable key that variants refer to. */
  readonly code: string;
  /** Display label. */
  readonly label: string;
  /** `#RRGGBB`, or `null` when the color has no swatch. */
  readonly hex: string | null;
  /** Product variants that use this color. */
  readonly variantCount: number;
  readonly createdAt: Date;
}
