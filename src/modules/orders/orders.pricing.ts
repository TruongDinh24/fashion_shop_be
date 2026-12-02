import { PUBLIC_PRODUCT_STATUS, type ProductStatus } from '../../constants/catalog.constants.js';
import { ISSUE_PATH_SEPARATOR } from '../../constants/app.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import {
  ORDER_DETAIL_CODES,
  ORDER_FIELDS,
  ORDER_MESSAGES,
} from '../../constants/orders.constants.js';
import {
  ConflictError,
  InternalError,
  UnprocessableEntityError,
} from '../../lib/errors/http-errors.js';
import type { ErrorDetail } from '../../types/api-response.types.js';
import type { RequestedLine } from './orders.types.js';

/** A variant row read (and locked) at checkout, with its snapshot text. */
export interface LockedVariant {
  readonly variantId: string;
  readonly productId: string;
  readonly productStatus: ProductStatus;
  readonly sku: string;
  readonly size: string;
  readonly colorCode: string;
  readonly colorLabel: string;
  readonly productName: string;
  readonly productSlug: string;
  readonly imageUrl: string | null;
  /** Variant override, else the product's base price. */
  readonly unitPrice: number;
  readonly currency: string;
  readonly stockQuantity: number;
}

export interface PricedLine {
  readonly variant: LockedVariant;
  readonly quantity: number;
  readonly lineTotal: number;
}

export interface PricedOrder {
  readonly currency: string;
  readonly lines: readonly PricedLine[];
  readonly subtotal: number;
  readonly shippingFee: number;
  readonly total: number;
}

interface IndexedLine {
  readonly line: RequestedLine;
  readonly index: number;
  readonly variant: LockedVariant | undefined;
}

/** A requested line whose variant exists and is for sale. */
interface PricedLineInput {
  readonly index: number;
  readonly quantity: number;
  readonly variant: LockedVariant;
}

function linePath(index: number, field: string): string {
  return [ORDER_FIELDS.ITEMS, String(index), field].join(ISSUE_PATH_SEPARATOR);
}

/** Integer amounts are summed as bigint so an overflow can never go unnoticed. */
function toSafeNumber(amount: bigint): number {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new InternalError({ message: ORDER_MESSAGES.AMOUNT_OUT_OF_RANGE });
  }
  return Number(amount);
}

function assertAvailable(lines: readonly IndexedLine[]): readonly PricedLineInput[] {
  const details: ErrorDetail[] = [];
  const available: PricedLineInput[] = [];
  for (const { line, index, variant } of lines) {
    if (variant?.productStatus !== PUBLIC_PRODUCT_STATUS) {
      details.push({
        path: linePath(index, ORDER_FIELDS.SKU),
        message: ORDER_MESSAGES.ITEM_UNAVAILABLE_LINE,
        code: ORDER_DETAIL_CODES.ITEM_UNAVAILABLE,
        context: { sku: line.sku },
      });
    } else {
      available.push({ index, quantity: line.quantity, variant });
    }
  }
  if (details.length > 0) {
    throw new UnprocessableEntityError({
      code: ERROR_CODES.ORDER_ITEM_UNAVAILABLE,
      message: ORDER_MESSAGES.ITEM_UNAVAILABLE,
      details,
    });
  }
  return available;
}

function assertSingleCurrency(lines: readonly PricedLineInput[]): string {
  const [first] = lines;
  if (first === undefined) {
    throw new InternalError();
  }
  const currency = first.variant.currency;
  const details = lines
    .filter((line) => line.variant.currency !== currency)
    .map((line): ErrorDetail => ({
      path: linePath(line.index, ORDER_FIELDS.SKU),
      message: ORDER_MESSAGES.CURRENCY_MISMATCH_LINE,
      code: ORDER_DETAIL_CODES.CURRENCY_MISMATCH,
      context: { currency: line.variant.currency, expected: currency },
    }));
  if (details.length > 0) {
    throw new UnprocessableEntityError({
      code: ERROR_CODES.ORDER_CURRENCY_MISMATCH,
      message: ORDER_MESSAGES.CURRENCY_MISMATCH,
      details,
    });
  }
  return currency;
}

/** Lines asking for more than the locked stock row holds. */
function stockShortages(lines: readonly PricedLineInput[]): readonly ErrorDetail[] {
  return lines
    .filter((line) => line.variant.stockQuantity < line.quantity)
    .map((line): ErrorDetail => ({
      path: linePath(line.index, ORDER_FIELDS.QUANTITY),
      message: ORDER_MESSAGES.INSUFFICIENT_STOCK_LINE,
      code: ORDER_DETAIL_CODES.INSUFFICIENT_STOCK,
      context: { requested: line.quantity, available: line.variant.stockQuantity },
    }));
}

export function insufficientStockError(details: readonly ErrorDetail[] = []): ConflictError {
  return new ConflictError({
    code: ERROR_CODES.INSUFFICIENT_STOCK,
    message: ORDER_MESSAGES.INSUFFICIENT_STOCK,
    ...(details.length > 0 ? { details } : {}),
  });
}

/**
 * Check the requested lines against the locked variants and price them. Every price comes from
 * the database; the client only chooses skus and quantities.
 * @throws UnprocessableEntityError ORDER_ITEM_UNAVAILABLE (unknown sku or product not active)
 * @throws UnprocessableEntityError ORDER_CURRENCY_MISMATCH
 * @throws ConflictError INSUFFICIENT_STOCK (details per line: requested and available)
 */
export function priceOrder(
  requested: readonly RequestedLine[],
  variantsBySku: ReadonlyMap<string, LockedVariant>,
  shippingFee: number,
): PricedOrder {
  const available = assertAvailable(
    requested.map((line, index) => ({ line, index, variant: variantsBySku.get(line.sku) })),
  );
  const currency = assertSingleCurrency(available);
  const shortages = stockShortages(available);
  if (shortages.length > 0) {
    throw insufficientStockError(shortages);
  }

  const lines = available.map((line) => ({
    variant: line.variant,
    quantity: line.quantity,
    total: BigInt(line.variant.unitPrice) * BigInt(line.quantity),
  }));
  const subtotal = lines.reduce((sum, line) => sum + line.total, BigInt(0));
  const total = subtotal + BigInt(shippingFee);

  return Object.freeze({
    currency,
    lines: lines.map((line): PricedLine =>
      Object.freeze({
        variant: line.variant,
        quantity: line.quantity,
        lineTotal: toSafeNumber(line.total),
      }),
    ),
    subtotal: toSafeNumber(subtotal),
    shippingFee,
    total: toSafeNumber(total),
  });
}
