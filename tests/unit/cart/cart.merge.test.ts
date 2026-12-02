import { describe, expect, it } from 'vitest';
import { CART_LIMITS, CART_SKIP_REASON } from '../../../src/constants/cart.constants.js';
import { planMerge } from '../../../src/modules/cart/cart.rules.js';
import type { CatalogLine, StoredLine } from '../../../src/modules/cart/cart.types.js';
import { catalogLine, catalogOf } from './cart-fixtures.js';

describe('planMerge', () => {
  function plan(
    existing: Readonly<Record<string, number>>,
    incoming: readonly StoredLine[],
    catalog: ReadonlyMap<string, CatalogLine>,
    maxLines: number = CART_LIMITS.MAX_LINES,
  ): ReturnType<typeof planMerge> {
    return planMerge({ existing: new Map(Object.entries(existing)), incoming, catalog, maxLines });
  }

  it('keeps the larger of the existing and the incoming quantity', () => {
    const catalog = catalogOf(catalogLine({ sku: 'A', stockQuantity: 10 }));
    expect(plan({ A: 4 }, [{ sku: 'A', quantity: 2 }], catalog).upserts).toEqual([
      { sku: 'A', quantity: 4 },
    ]);
    expect(plan({ A: 2 }, [{ sku: 'A', quantity: 4 }], catalog).upserts).toEqual([
      { sku: 'A', quantity: 4 },
    ]);
  });

  it('is idempotent: merging its own output again changes nothing', () => {
    const catalog = catalogOf(
      catalogLine({ sku: 'A', stockQuantity: 10 }),
      catalogLine({ sku: 'B', stockQuantity: 3 }),
    );
    const incoming: readonly StoredLine[] = [
      { sku: 'A', quantity: 2 },
      { sku: 'B', quantity: 9 },
    ];
    const first = plan({ A: 1 }, incoming, catalog);
    const afterFirst = Object.fromEntries(first.upserts.map((line) => [line.sku, line.quantity]));
    expect(plan(afterFirst, incoming, catalog).upserts).toEqual(first.upserts);
  });

  it('clamps to stock and to the line cap and reports the adjustment', () => {
    const catalog = catalogOf(
      catalogLine({ sku: 'A', stockQuantity: 3 }),
      catalogLine({ sku: 'B', stockQuantity: 500 }),
    );
    const result = plan(
      {},
      [
        { sku: 'A', quantity: 9 },
        { sku: 'B', quantity: 120 },
      ],
      catalog,
    );
    expect(result.upserts).toEqual([
      { sku: 'A', quantity: 3 },
      { sku: 'B', quantity: CART_LIMITS.MAX_QUANTITY },
    ]);
    expect(result.adjusted).toEqual([
      { sku: 'A', requested: 9, applied: 3 },
      { sku: 'B', requested: 120, applied: CART_LIMITS.MAX_QUANTITY },
    ]);
    expect(result.skipped).toEqual([]);
  });

  it('never lowers an existing line that is already above stock', () => {
    const catalog = catalogOf(catalogLine({ sku: 'A', stockQuantity: 3 }));
    const result = plan({ A: 5 }, [{ sku: 'A', quantity: 2 }], catalog);
    expect(result.upserts).toEqual([{ sku: 'A', quantity: 5 }]);
    expect(result.adjusted).toEqual([]);
  });

  it('does not report an adjustment when the applied quantity is not below the requested one', () => {
    const catalog = catalogOf(catalogLine({ sku: 'A', stockQuantity: 1 }));
    const result = plan({ A: 3 }, [{ sku: 'A', quantity: 2 }], catalog);
    expect(result.upserts).toEqual([{ sku: 'A', quantity: 3 }]);
    expect(result.adjusted).toEqual([]);
  });

  it('skips unknown and inactive skus as unavailable', () => {
    const catalog = catalogOf(catalogLine({ sku: 'DRAFT', productStatus: 'draft' }));
    const result = plan(
      {},
      [
        { sku: 'NOPE', quantity: 1 },
        { sku: 'DRAFT', quantity: 1 },
      ],
      catalog,
    );
    expect(result.upserts).toEqual([]);
    expect(result.skipped).toEqual([
      { sku: 'NOPE', reason: CART_SKIP_REASON.UNAVAILABLE },
      { sku: 'DRAFT', reason: CART_SKIP_REASON.UNAVAILABLE },
    ]);
  });

  it('skips a new line whose stock is 0 as out_of_stock', () => {
    const catalog = catalogOf(catalogLine({ sku: 'A', stockQuantity: 0 }));
    const result = plan({}, [{ sku: 'A', quantity: 2 }], catalog);
    expect(result.upserts).toEqual([]);
    expect(result.skipped).toEqual([{ sku: 'A', reason: CART_SKIP_REASON.OUT_OF_STOCK }]);
  });

  it('skips a new line over the cap but still raises an existing one', () => {
    const catalog = catalogOf(
      catalogLine({ sku: 'OLD', stockQuantity: 9 }),
      catalogLine({ sku: 'NEW', stockQuantity: 9 }),
    );
    const result = plan(
      { OLD: 1, OTHER: 1 },
      [
        { sku: 'NEW', quantity: 1 },
        { sku: 'OLD', quantity: 3 },
      ],
      catalog,
      2,
    );
    expect(result.skipped).toEqual([{ sku: 'NEW', reason: CART_SKIP_REASON.LINE_LIMIT }]);
    expect(result.upserts).toEqual([{ sku: 'OLD', quantity: 3 }]);
  });

  it('lets unsellable lines leave room for sellable ones', () => {
    const catalog = catalogOf(catalogLine({ sku: 'NEW', stockQuantity: 9 }));
    const result = plan(
      { OTHER: 1 },
      [
        { sku: 'GONE', quantity: 1 },
        { sku: 'NEW', quantity: 1 },
      ],
      catalog,
      2,
    );
    expect(result.upserts).toEqual([{ sku: 'NEW', quantity: 1 }]);
    expect(result.skipped).toEqual([{ sku: 'GONE', reason: CART_SKIP_REASON.UNAVAILABLE }]);
  });

  it('processes lines in input order', () => {
    const catalog = catalogOf(
      catalogLine({ sku: 'A', stockQuantity: 9 }),
      catalogLine({ sku: 'B', stockQuantity: 9 }),
      catalogLine({ sku: 'C', stockQuantity: 9 }),
    );
    const result = plan(
      {},
      [
        { sku: 'C', quantity: 1 },
        { sku: 'A', quantity: 1 },
        { sku: 'B', quantity: 1 },
      ],
      catalog,
    );
    expect(result.upserts.map((line) => line.sku)).toEqual(['C', 'A', 'B']);
  });
});
