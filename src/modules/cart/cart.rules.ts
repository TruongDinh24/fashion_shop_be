/**
 * Pure cart rules: how a stored line reads against the live catalog, which quantity a change
 * may take, and how a guest cart merges. No I/O, so every rule is unit-tested without a database.
 */
import { PUBLIC_PRODUCT_STATUS } from '../../constants/catalog.constants.js';
import {
  CART_DEFAULT_CURRENCY,
  CART_DETAIL_CODES,
  CART_FIELDS,
  CART_LIMITS,
  CART_LINE_STATUS,
  CART_MESSAGES,
  CART_QUANTITY_MODES,
  CART_SKIP_REASON,
  type CartLineStatus,
  type CartQuantityMode,
} from '../../constants/cart.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ConflictError, UnprocessableEntityError } from '../../lib/errors/http-errors.js';
import type {
  CartLineView,
  CartView,
  CatalogLine,
  MergeAdjustment,
  MergePlan,
  MergeSkip,
  StoredLine,
} from './cart.types.js';

function isSellable(catalog: CatalogLine | undefined): catalog is CatalogLine {
  return catalog?.productStatus === PUBLIC_PRODUCT_STATUS;
}

/** How a line of `quantity` reads against the catalog right now. */
export function deriveLineStatus(
  quantity: number,
  catalog: CatalogLine | undefined,
): CartLineStatus {
  if (!isSellable(catalog)) {
    return CART_LINE_STATUS.UNAVAILABLE;
  }
  if (catalog.stockQuantity === 0) {
    return CART_LINE_STATUS.OUT_OF_STOCK;
  }
  return catalog.stockQuantity < quantity
    ? CART_LINE_STATUS.INSUFFICIENT_STOCK
    : CART_LINE_STATUS.OK;
}

function toLineView(line: StoredLine, catalog: CatalogLine | undefined): CartLineView {
  const status = deriveLineStatus(line.quantity, catalog);
  if (catalog === undefined || status === CART_LINE_STATUS.UNAVAILABLE) {
    return {
      sku: line.sku,
      quantity: line.quantity,
      status,
      available: null,
      productSlug: null,
      productName: null,
      size: null,
      colorCode: null,
      colorLabel: null,
      imageUrl: null,
      unitPrice: null,
      lineTotal: null,
    };
  }
  return {
    sku: line.sku,
    quantity: line.quantity,
    status,
    available: catalog.stockQuantity,
    productSlug: catalog.productSlug,
    productName: catalog.productName,
    size: catalog.size,
    colorCode: catalog.colorCode,
    colorLabel: catalog.colorLabel,
    imageUrl: catalog.imageUrl,
    unitPrice: catalog.unitPrice,
    lineTotal: catalog.unitPrice * line.quantity,
  };
}

/**
 * The cart as the customer sees it. Prices are never stored, so this is the one place a line
 * gets its price; the subtotal counts only lines checkout could accept (`ok`).
 */
export function buildCartView(
  stored: readonly StoredLine[],
  catalog: ReadonlyMap<string, CatalogLine>,
): CartView {
  const items = stored.map((line) => toLineView(line, catalog.get(line.sku)));
  const sellable = stored
    .map((line) => catalog.get(line.sku))
    .find((entry): entry is CatalogLine => entry !== undefined);
  return {
    items,
    currency: sellable?.currency ?? CART_DEFAULT_CURRENCY,
    subtotal: items.reduce(
      (sum, line) => (line.status === CART_LINE_STATUS.OK ? sum + (line.lineTotal ?? 0) : sum),
      0,
    ),
    itemCount: items.reduce((sum, line) => sum + line.quantity, 0),
    lineCount: items.length,
    hasIssues: items.some((line) => line.status !== CART_LINE_STATUS.OK),
  };
}

export interface ResolveQuantityInput {
  readonly catalog: CatalogLine | undefined;
  /** Quantity already in the cart, `undefined` when the sku has no line yet. */
  readonly current: number | undefined;
  readonly requested: number;
  readonly mode: CartQuantityMode;
  /** Lines the cart holds now. */
  readonly lineCount: number;
}

function unavailableError(): UnprocessableEntityError {
  return new UnprocessableEntityError({
    code: ERROR_CODES.CART_ITEM_UNAVAILABLE,
    message: CART_MESSAGES.ITEM_UNAVAILABLE,
    details: [
      {
        path: CART_FIELDS.SKU,
        message: CART_MESSAGES.ITEM_UNAVAILABLE,
        code: CART_DETAIL_CODES.ITEM_UNAVAILABLE,
      },
    ],
  });
}

function quantityLimitError(): UnprocessableEntityError {
  return new UnprocessableEntityError({
    code: ERROR_CODES.CART_QUANTITY_LIMIT,
    message: CART_MESSAGES.QUANTITY_LIMIT,
    details: [
      {
        path: CART_FIELDS.QUANTITY,
        message: CART_MESSAGES.QUANTITY_LIMIT,
        code: CART_DETAIL_CODES.QUANTITY_LIMIT,
        context: { max: CART_LIMITS.MAX_QUANTITY },
      },
    ],
  });
}

function insufficientStockError(requested: number, available: number): ConflictError {
  return new ConflictError({
    code: ERROR_CODES.INSUFFICIENT_STOCK,
    message: CART_MESSAGES.INSUFFICIENT_STOCK,
    details: [
      {
        path: CART_FIELDS.QUANTITY,
        message: CART_MESSAGES.INSUFFICIENT_STOCK,
        code: CART_DETAIL_CODES.INSUFFICIENT_STOCK,
        context: { requested, available },
      },
    ],
  });
}

function lineLimitError(): UnprocessableEntityError {
  return new UnprocessableEntityError({
    code: ERROR_CODES.CART_LINE_LIMIT,
    message: CART_MESSAGES.LINE_LIMIT,
    details: [
      {
        path: CART_FIELDS.SKU,
        message: CART_MESSAGES.LINE_LIMIT,
        code: CART_DETAIL_CODES.LINE_LIMIT,
        context: { max: CART_LIMITS.MAX_LINES },
      },
    ],
  });
}

/**
 * The quantity a line takes after an add or a set. Lowering a line (a set at or below the
 * current quantity) is always allowed, so a line gone unavailable or over stock can still be
 * reduced; anything that raises it is checked, in this order: sellable, line cap, stock, and
 * (for a new line) the line limit.
 * @throws UnprocessableEntityError CART_ITEM_UNAVAILABLE, CART_QUANTITY_LIMIT, CART_LINE_LIMIT
 * @throws ConflictError INSUFFICIENT_STOCK
 */
export function resolveQuantity(input: ResolveQuantityInput): number {
  const { catalog, current, requested, mode, lineCount } = input;
  if (mode === CART_QUANTITY_MODES.SET && current !== undefined && requested <= current) {
    return requested;
  }
  const target = mode === CART_QUANTITY_MODES.ADD ? (current ?? 0) + requested : requested;
  if (!isSellable(catalog)) {
    throw unavailableError();
  }
  if (target > CART_LIMITS.MAX_QUANTITY) {
    throw quantityLimitError();
  }
  if (target > catalog.stockQuantity) {
    throw insufficientStockError(target, catalog.stockQuantity);
  }
  if (current === undefined && lineCount >= CART_LIMITS.MAX_LINES) {
    throw lineLimitError();
  }
  return target;
}

export interface PlanMergeInput {
  /** The cart as stored: quantity by sku. */
  readonly existing: ReadonlyMap<string, number>;
  readonly incoming: readonly StoredLine[];
  readonly catalog: ReadonlyMap<string, CatalogLine>;
  readonly maxLines: number;
}

/**
 * Decide what a guest cart changes. Every stored quantity becomes
 * `max(existing, min(incoming, line cap, stock))`: a merge never lowers a line and repeating it
 * changes nothing. Lines are handled in input order; only lines that would create a new row
 * count against the line limit.
 */
export function planMerge(input: PlanMergeInput): MergePlan {
  const { existing, incoming, catalog, maxLines } = input;
  const upserts: StoredLine[] = [];
  const skipped: MergeSkip[] = [];
  const adjusted: MergeAdjustment[] = [];
  let lineCount = existing.size;

  for (const { sku, quantity } of incoming) {
    const entry = catalog.get(sku);
    if (!isSellable(entry)) {
      skipped.push({ sku, reason: CART_SKIP_REASON.UNAVAILABLE });
      continue;
    }
    const clamped = Math.min(quantity, CART_LIMITS.MAX_QUANTITY, entry.stockQuantity);
    const stored = existing.get(sku);
    if (stored === undefined && clamped === 0) {
      skipped.push({ sku, reason: CART_SKIP_REASON.OUT_OF_STOCK });
      continue;
    }
    if (stored === undefined && lineCount >= maxLines) {
      skipped.push({ sku, reason: CART_SKIP_REASON.LINE_LIMIT });
      continue;
    }
    const applied = Math.max(stored ?? 0, clamped);
    if (stored === undefined) {
      lineCount += 1;
    }
    upserts.push({ sku, quantity: applied });
    if (applied < quantity) {
      adjusted.push({ sku, requested: quantity, applied });
    }
  }
  return { upserts, skipped, adjusted };
}
