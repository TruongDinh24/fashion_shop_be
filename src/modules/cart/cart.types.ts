import type { ProductStatus } from '../../constants/catalog.constants.js';
import type { CartLineStatus, CartSkipReason } from '../../constants/cart.constants.js';

/** A cart row as stored: the sku and how many. Everything else is read live. */
export interface StoredLine {
  readonly sku: string;
  readonly quantity: number;
}

/** What the catalog says about a sku right now. */
export interface CatalogLine {
  readonly sku: string;
  readonly productSlug: string;
  readonly productName: string;
  readonly size: string;
  readonly colorCode: string;
  readonly colorLabel: string;
  readonly imageUrl: string | null;
  /** Variant override, else the product's base price (integer VND). */
  readonly unitPrice: number;
  readonly currency: string;
  readonly stockQuantity: number;
  readonly productStatus: ProductStatus;
}

/** One line of `GET /cart`. Product fields are `null` when the variant no longer exists. */
export interface CartLineView {
  readonly sku: string;
  readonly quantity: number;
  readonly status: CartLineStatus;
  readonly available: number | null;
  readonly productSlug: string | null;
  readonly productName: string | null;
  readonly size: string | null;
  readonly colorCode: string | null;
  readonly colorLabel: string | null;
  readonly imageUrl: string | null;
  readonly unitPrice: number | null;
  readonly lineTotal: number | null;
}

export interface CartView {
  readonly items: readonly CartLineView[];
  readonly currency: string;
  /** Sum of `lineTotal` over `ok` lines only. */
  readonly subtotal: number;
  /** Sum of the quantities of every line. */
  readonly itemCount: number;
  readonly lineCount: number;
  readonly hasIssues: boolean;
}

export interface MergeSkip {
  readonly sku: string;
  readonly reason: CartSkipReason;
}

export interface MergeAdjustment {
  readonly sku: string;
  readonly requested: number;
  readonly applied: number;
}

export interface MergePlan {
  readonly upserts: readonly StoredLine[];
  readonly skipped: readonly MergeSkip[];
  readonly adjusted: readonly MergeAdjustment[];
}

export type MergeResult = CartView & {
  readonly skipped: readonly MergeSkip[];
  readonly adjusted: readonly MergeAdjustment[];
};
