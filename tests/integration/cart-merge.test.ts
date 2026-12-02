import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CART_LIMITS,
  CART_LINE_STATUS,
  CART_SKIP_REASON,
} from '../../src/constants/cart.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import type { MergeResult } from '../../src/modules/cart/cart.types.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  bearer,
  bulkSku,
  CART_MERGE_PATH,
  cartApi,
  type CartBody,
  DRAFT_SKU,
  fillCart,
  insertBulkVariants,
  setStock,
  SHOE_SKU,
  SHOE_STOCK,
  SOLD_OUT_SKU,
  TEE_SKU,
} from '../helpers/cart-api.js';

interface MergeBody {
  readonly success: true;
  readonly data: MergeResult;
}

describe('POST /cart/merge (real database)', () => {
  const context = useAdminTestContext();
  const api = cartApi(context);

  async function merged(token: string, items: readonly { sku: string; quantity: number }[]) {
    const response = await api.merge(token, items);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as MergeBody).data;
  }

  it('stores the lines of a guest cart in body order and answers with the cart', async () => {
    const user = await context.registerCustomer();
    const data = await merged(user.token, [
      { sku: TEE_SKU, quantity: 2 },
      { sku: SHOE_SKU, quantity: 1 },
    ]);
    expect(data.items.map((line) => line.sku)).toEqual([TEE_SKU, SHOE_SKU]);
    expect(data.items.map((line) => line.quantity)).toEqual([2, 1]);
    expect(data).toMatchObject({ skipped: [], adjusted: [], lineCount: 2, itemCount: 3 });
  });

  it('is idempotent: merging the same body again changes nothing', async () => {
    const user = await context.registerCustomer();
    const body = [
      { sku: SHOE_SKU, quantity: 3 },
      { sku: TEE_SKU, quantity: 2 },
    ];
    const first = await merged(user.token, body);
    const second = await merged(user.token, body);
    expect(second.items).toEqual(first.items);
    expect(second.itemCount).toBe(first.itemCount);
  });

  it('keeps the larger of the stored and the incoming quantity', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 4);
    await api.add(user.token, TEE_SKU, 2);
    const data = await merged(user.token, [
      { sku: SHOE_SKU, quantity: 2 },
      { sku: TEE_SKU, quantity: 4 },
    ]);
    expect(data.items.map((line) => [line.sku, line.quantity])).toEqual([
      [SHOE_SKU, 4],
      [TEE_SKU, 4],
    ]);
  });

  it('clamps to stock and reports what was applied', async () => {
    const user = await context.registerCustomer();
    const data = await merged(user.token, [{ sku: SHOE_SKU, quantity: SHOE_STOCK + 4 }]);
    expect(data.items[0]?.quantity).toBe(SHOE_STOCK);
    expect(data.adjusted).toEqual([
      { sku: SHOE_SKU, requested: SHOE_STOCK + 4, applied: SHOE_STOCK },
    ]);
    expect(data.skipped).toEqual([]);
  });

  it('skips what cannot be sold without failing the call, and stores the rest', async () => {
    const user = await context.registerCustomer();
    const data = await merged(user.token, [
      { sku: SOLD_OUT_SKU, quantity: 1 },
      { sku: 'NO-SUCH-SKU', quantity: 1 },
      { sku: DRAFT_SKU, quantity: 1 },
      { sku: TEE_SKU, quantity: 1 },
    ]);
    expect(data.skipped).toEqual([
      { sku: SOLD_OUT_SKU, reason: CART_SKIP_REASON.OUT_OF_STOCK },
      { sku: 'NO-SUCH-SKU', reason: CART_SKIP_REASON.UNAVAILABLE },
      { sku: DRAFT_SKU, reason: CART_SKIP_REASON.UNAVAILABLE },
    ]);
    expect(data.items.map((line) => line.sku)).toEqual([TEE_SKU]);
  });

  it('never lowers a stored line that is already above stock', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 3);
    await setStock(context, SHOE_SKU, 1);
    const data = await merged(user.token, [{ sku: SHOE_SKU, quantity: 2 }]);
    expect(data.items[0]).toMatchObject({
      quantity: 3,
      status: CART_LINE_STATUS.INSUFFICIENT_STOCK,
    });
    expect(data.adjusted).toEqual([]);
  });

  it('skips a new line at the line limit but still raises an existing one', async () => {
    const user = await context.registerCustomer();
    await insertBulkVariants(context, CART_LIMITS.MAX_LINES + 1);
    await fillCart(context, user.id, CART_LIMITS.MAX_LINES);
    const data = await merged(user.token, [
      { sku: bulkSku(CART_LIMITS.MAX_LINES + 1), quantity: 1 },
      { sku: bulkSku(1), quantity: 3 },
    ]);
    expect(data.skipped).toEqual([
      { sku: bulkSku(CART_LIMITS.MAX_LINES + 1), reason: CART_SKIP_REASON.LINE_LIMIT },
    ]);
    expect(data.lineCount).toBe(CART_LIMITS.MAX_LINES);
    expect(data.items.find((line) => line.sku === bulkSku(1))?.quantity).toBe(3);
  });

  it("leaves another user's cart untouched", async () => {
    const owner = await context.registerCustomer('owner@example.com');
    const guest = await context.registerCustomer('guest@example.com');
    await api.add(owner.token, SHOE_SKU, 2);
    await merged(guest.token, [{ sku: SHOE_SKU, quantity: 5 }]);
    const { data } = (await api.get(owner.token)).body as CartBody;
    expect(data.items[0]?.quantity).toBe(2);
  });

  it('answers 401 without a token', async () => {
    const response = await request(context.testApp.app)
      .post(CART_MERGE_PATH)
      .send({ items: [{ sku: SHOE_SKU, quantity: 1 }] });
    expect(response.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  describe('validation', () => {
    async function post(token: string, body: object) {
      return request(context.testApp.app).post(CART_MERGE_PATH).set(bearer(token)).send(body);
    }

    it('answers 400 with the path of a repeated sku', async () => {
      const user = await context.registerCustomer();
      const response = await post(user.token, {
        items: [
          { sku: SHOE_SKU, quantity: 1 },
          { sku: SHOE_SKU, quantity: 2 },
        ],
      });
      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      const body = response.body as { error: { details: readonly { path: string }[] } };
      expect(body.error.details.map((detail) => detail.path)).toContain('body.items.1.sku');
    });

    it.each([
      ['an empty items array', { items: [] }],
      ['no items', {}],
      ['a zero quantity', { items: [{ sku: SHOE_SKU, quantity: 0 }] }],
      ['a fractional quantity', { items: [{ sku: SHOE_SKU, quantity: 1.5 }] }],
      ['an unknown key on a line', { items: [{ sku: SHOE_SKU, quantity: 1, price: 1 }] }],
      ['an unknown key on the body', { items: [{ sku: SHOE_SKU, quantity: 1 }], note: 'x' }],
      [
        'too many lines',
        {
          items: Array.from({ length: CART_LIMITS.MAX_LINES + 1 }, (_unused, index) => ({
            sku: bulkSku(index),
            quantity: 1,
          })),
        },
      ],
    ])('answers 400 for %s', async (_name, body) => {
      const user = await context.registerCustomer();
      expect((await post(user.token, body)).status).toBe(HTTP_STATUS.BAD_REQUEST);
    });
  });
});
