import { describe, expect, it } from 'vitest';
import {
  CART_DEFAULT_CURRENCY,
  CART_LIMITS,
  CART_LINE_STATUS,
  CART_QUANTITY_MODES,
} from '../../../src/constants/cart.constants.js';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { ConflictError, UnprocessableEntityError } from '../../../src/lib/errors/http-errors.js';
import type { StoredLine } from '../../../src/modules/cart/cart.types.js';
import {
  buildCartView,
  deriveLineStatus,
  resolveQuantity,
} from '../../../src/modules/cart/cart.rules.js';
import { catalogLine, catalogOf } from './cart-fixtures.js';

function caught(work: () => void): Error {
  try {
    work();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error('expected the call to throw');
}

describe('deriveLineStatus', () => {
  it('is unavailable without a catalog row', () => {
    expect(deriveLineStatus(1, undefined)).toBe(CART_LINE_STATUS.UNAVAILABLE);
  });

  it.each(['draft', 'archived'] as const)('is unavailable for a %s product', (productStatus) => {
    expect(deriveLineStatus(1, catalogLine({ productStatus }))).toBe(CART_LINE_STATUS.UNAVAILABLE);
  });

  it('is out_of_stock when stock is 0', () => {
    expect(deriveLineStatus(1, catalogLine({ stockQuantity: 0 }))).toBe(
      CART_LINE_STATUS.OUT_OF_STOCK,
    );
  });

  it('is insufficient_stock when stock is below the quantity', () => {
    expect(deriveLineStatus(3, catalogLine({ stockQuantity: 2 }))).toBe(
      CART_LINE_STATUS.INSUFFICIENT_STOCK,
    );
  });

  it('is ok when stock equals the quantity', () => {
    expect(deriveLineStatus(3, catalogLine({ stockQuantity: 3 }))).toBe(CART_LINE_STATUS.OK);
  });
});

describe('buildCartView', () => {
  it('describes an empty cart', () => {
    expect(buildCartView([], new Map())).toEqual({
      items: [],
      currency: CART_DEFAULT_CURRENCY,
      subtotal: 0,
      itemCount: 0,
      lineCount: 0,
      hasIssues: false,
    });
  });

  it('prices a line with integer VND', () => {
    const view = buildCartView(
      [{ sku: 'SKU-1', quantity: 3 }],
      catalogOf(catalogLine({ unitPrice: 1_800_000 })),
    );
    expect(view.items[0]).toMatchObject({
      status: CART_LINE_STATUS.OK,
      unitPrice: 1_800_000,
      lineTotal: 5_400_000,
      available: 5,
      productName: 'Running shoe',
      colorLabel: 'Đen',
    });
    expect(view.subtotal).toBe(5_400_000);
  });

  it('sums the subtotal over ok lines only, but counts every line and unit', () => {
    const stored: readonly StoredLine[] = [
      { sku: 'OK', quantity: 2 },
      { sku: 'LOW', quantity: 4 },
      { sku: 'GONE', quantity: 1 },
    ];
    const view = buildCartView(
      stored,
      catalogOf(
        catalogLine({ sku: 'OK', unitPrice: 100 }),
        catalogLine({ sku: 'LOW', unitPrice: 50, stockQuantity: 1 }),
      ),
    );
    expect(view.subtotal).toBe(200);
    expect(view.itemCount).toBe(7);
    expect(view.lineCount).toBe(3);
    expect(view.hasIssues).toBe(true);
    expect(view.items.map((line) => line.sku)).toEqual(['OK', 'LOW', 'GONE']);
  });

  it('shows an unavailable line with null product fields', () => {
    const view = buildCartView([{ sku: 'GONE', quantity: 2 }], new Map());
    expect(view.items[0]).toEqual({
      sku: 'GONE',
      quantity: 2,
      status: CART_LINE_STATUS.UNAVAILABLE,
      available: null,
      productSlug: null,
      productName: null,
      size: null,
      colorCode: null,
      colorLabel: null,
      imageUrl: null,
      unitPrice: null,
      lineTotal: null,
    });
  });

  it('takes the currency of the first sellable line', () => {
    const view = buildCartView(
      [
        { sku: 'GONE', quantity: 1 },
        { sku: 'SKU-1', quantity: 1 },
      ],
      catalogOf(catalogLine({ currency: 'USD' })),
    );
    expect(view.currency).toBe('USD');
  });
});

describe('resolveQuantity', () => {
  const base = { catalog: catalogLine(), current: undefined, requested: 1, lineCount: 0 };

  it('sets a lower quantity with no checks, even for an unavailable line', () => {
    expect(
      resolveQuantity({
        ...base,
        catalog: undefined,
        current: 4,
        requested: 2,
        mode: CART_QUANTITY_MODES.SET,
      }),
    ).toBe(2);
  });

  it('sets a lower quantity on a line that is over stock', () => {
    expect(
      resolveQuantity({
        ...base,
        catalog: catalogLine({ stockQuantity: 1 }),
        current: 3,
        requested: 2,
        mode: CART_QUANTITY_MODES.SET,
      }),
    ).toBe(2);
  });

  it('adds to the current quantity', () => {
    expect(
      resolveQuantity({ ...base, current: 2, requested: 3, mode: CART_QUANTITY_MODES.ADD }),
    ).toBe(5);
  });

  it('rejects an unknown or inactive product', () => {
    const error = caught(() =>
      resolveQuantity({ ...base, catalog: undefined, mode: CART_QUANTITY_MODES.ADD }),
    );
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error).toMatchObject({ code: ERROR_CODES.CART_ITEM_UNAVAILABLE });
    const draft = caught(() =>
      resolveQuantity({
        ...base,
        catalog: catalogLine({ productStatus: 'draft' }),
        mode: CART_QUANTITY_MODES.ADD,
      }),
    );
    expect(draft).toMatchObject({ code: ERROR_CODES.CART_ITEM_UNAVAILABLE });
  });

  it('rejects an add that passes the line cap, with the max in the context', () => {
    const error = caught(() =>
      resolveQuantity({
        ...base,
        catalog: catalogLine({ stockQuantity: 500 }),
        current: CART_LIMITS.MAX_QUANTITY,
        requested: 1,
        mode: CART_QUANTITY_MODES.ADD,
      }),
    );
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error).toMatchObject({
      code: ERROR_CODES.CART_QUANTITY_LIMIT,
      details: [expect.objectContaining({ context: { max: CART_LIMITS.MAX_QUANTITY } })],
    });
  });

  it('rejects a quantity above stock, stock 0 included, with requested and available', () => {
    const over = caught(() =>
      resolveQuantity({
        ...base,
        catalog: catalogLine({ stockQuantity: 5 }),
        requested: 6,
        mode: CART_QUANTITY_MODES.ADD,
      }),
    );
    expect(over).toBeInstanceOf(ConflictError);
    expect(over).toMatchObject({
      code: ERROR_CODES.INSUFFICIENT_STOCK,
      details: [expect.objectContaining({ context: { requested: 6, available: 5 } })],
    });
    const empty = caught(() =>
      resolveQuantity({
        ...base,
        catalog: catalogLine({ stockQuantity: 0 }),
        mode: CART_QUANTITY_MODES.ADD,
      }),
    );
    expect(empty).toMatchObject({
      details: [expect.objectContaining({ context: { requested: 1, available: 0 } })],
    });
  });

  it('accepts a quantity equal to stock', () => {
    expect(
      resolveQuantity({
        ...base,
        catalog: catalogLine({ stockQuantity: 5 }),
        requested: 5,
        mode: CART_QUANTITY_MODES.ADD,
      }),
    ).toBe(5);
  });

  it('rejects a new line when the cart is full, but not a raise of an existing line', () => {
    const error = caught(() =>
      resolveQuantity({ ...base, lineCount: CART_LIMITS.MAX_LINES, mode: CART_QUANTITY_MODES.ADD }),
    );
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error).toMatchObject({ code: ERROR_CODES.CART_LINE_LIMIT });
    expect(
      resolveQuantity({
        ...base,
        current: 1,
        requested: 1,
        lineCount: CART_LIMITS.MAX_LINES,
        mode: CART_QUANTITY_MODES.ADD,
      }),
    ).toBe(2);
  });

  it('checks in the order unavailable, quantity limit, stock, line limit', () => {
    const everythingWrong = {
      ...base,
      catalog: catalogLine({ stockQuantity: 0 }),
      current: undefined,
      requested: CART_LIMITS.MAX_QUANTITY + 1,
      lineCount: CART_LIMITS.MAX_LINES,
      mode: CART_QUANTITY_MODES.ADD,
    };
    expect(caught(() => resolveQuantity({ ...everythingWrong, catalog: undefined }))).toMatchObject(
      {
        code: ERROR_CODES.CART_ITEM_UNAVAILABLE,
      },
    );
    expect(caught(() => resolveQuantity(everythingWrong))).toMatchObject({
      code: ERROR_CODES.CART_QUANTITY_LIMIT,
    });
    expect(caught(() => resolveQuantity({ ...everythingWrong, requested: 1 }))).toMatchObject({
      code: ERROR_CODES.INSUFFICIENT_STOCK,
    });
    expect(
      caught(() =>
        resolveQuantity({
          ...everythingWrong,
          catalog: catalogLine({ stockQuantity: 9 }),
          requested: 1,
        }),
      ),
    ).toMatchObject({ code: ERROR_CODES.CART_LINE_LIMIT });
  });
});
