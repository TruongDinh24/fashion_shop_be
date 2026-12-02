/** Placing an order takes what was bought out of the cart (spec 4.5). */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX, ROUTES } from '../../src/constants/routes.constants.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  bearer,
  cartApi,
  type CartBody,
  SHOE_SKU,
  SHOE_WHITE_SKU,
  SOLD_OUT_SKU,
  TEE_SKU,
} from '../helpers/cart-api.js';

const ORDERS_PATH = `${API_PREFIX}${ROUTES.ORDERS.BASE}`;
const SHIPPING = Object.freeze({
  recipientName: 'Nguyễn Văn A',
  phone: '0901234567',
  addressLine: '1 Lê Lợi',
  ward: 'Bến Nghé',
  district: 'Quận 1',
  province: 'TP. Hồ Chí Minh',
} as const);

/** How long a request that must wait for the cart lock is observed before the lock is released. */
const LOCK_WAIT_MS = 400;

interface Line {
  readonly sku: string;
  readonly quantity: number;
}

describe('checkout and the cart (real database)', () => {
  const context = useAdminTestContext();
  const api = cartApi(context);

  function placeOrder(token: string, items: readonly Line[], clientRequestId?: string) {
    return request(context.testApp.app)
      .post(ORDERS_PATH)
      .set(bearer(token))
      .send({
        items,
        shipping: SHIPPING,
        ...(clientRequestId === undefined ? {} : { clientRequestId }),
      });
  }

  async function cartLines(token: string): Promise<readonly [string, number][]> {
    const { data } = (await api.get(token)).body as CartBody;
    return data.items.map((line) => [line.sku, line.quantity]);
  }

  it('removes a line that was ordered in full', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 2);
    expect((await placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }])).status).toBe(
      HTTP_STATUS.CREATED,
    );
    expect(await cartLines(user.token)).toEqual([]);
  });

  it('reduces a line that was ordered in part', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 5);
    await placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }]);
    expect(await cartLines(user.token)).toEqual([[SHOE_SKU, 3]]);
  });

  it('ignores ordered skus that are not in the cart and keeps the other lines', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_WHITE_SKU, 1);
    const response = await placeOrder(user.token, [{ sku: TEE_SKU, quantity: 1 }]);
    expect(response.status).toBe(HTTP_STATUS.CREATED);
    expect(await cartLines(user.token)).toEqual([[SHOE_WHITE_SKU, 1]]);
  });

  it('handles several lines of one order', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 3);
    await api.add(user.token, TEE_SKU, 2);
    await api.add(user.token, SHOE_WHITE_SKU, 1);
    await placeOrder(user.token, [
      { sku: TEE_SKU, quantity: 2 },
      { sku: SHOE_SKU, quantity: 1 },
    ]);
    expect(await cartLines(user.token)).toEqual([
      [SHOE_SKU, 2],
      [SHOE_WHITE_SKU, 1],
    ]);
  });

  it('leaves the cart untouched when the order fails', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 2);
    const soldOut = await placeOrder(user.token, [
      { sku: SHOE_SKU, quantity: 1 },
      { sku: SOLD_OUT_SKU, quantity: 1 },
    ]);
    const unknown = await placeOrder(user.token, [
      { sku: SHOE_SKU, quantity: 1 },
      { sku: 'NO-SUCH-SKU', quantity: 1 },
    ]);
    expect(soldOut.status).toBe(HTTP_STATUS.CONFLICT);
    expect(unknown.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect(await cartLines(user.token)).toEqual([[SHOE_SKU, 2]]);
  });

  it('does not touch the cart when a clientRequestId replay answers 200', async () => {
    const user = await context.registerCustomer();
    const clientRequestId = randomUUID();
    await api.add(user.token, SHOE_SKU, 2);
    const first = await placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }], clientRequestId);
    expect(first.status).toBe(HTTP_STATUS.CREATED);
    await api.add(user.token, SHOE_SKU, 1);
    const replay = await placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }], clientRequestId);
    expect(replay.status).toBe(HTTP_STATUS.OK);
    expect(await cartLines(user.token)).toEqual([[SHOE_SKU, 1]]);
  });

  it("does not touch another user's cart", async () => {
    const buyer = await context.registerCustomer('buyer@example.com');
    const other = await context.registerCustomer('other@example.com');
    await api.add(buyer.token, SHOE_SKU, 1);
    await api.add(other.token, SHOE_SKU, 2);
    await placeOrder(buyer.token, [{ sku: SHOE_SKU, quantity: 1 }]);
    expect(await cartLines(buyer.token)).toEqual([]);
    expect(await cartLines(other.token)).toEqual([[SHOE_SKU, 2]]);
  });

  it('reduces 5 by 3 to 2 (the delete must run before the update)', async () => {
    const user = await context.registerCustomer();
    await api.add(user.token, SHOE_SKU, 5);
    await placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 3 }]);
    expect(await cartLines(user.token)).toEqual([[SHOE_SKU, 2]]);
  });

  describe('against cart writers of the same user', () => {
    /** Hold the user's cart lock in another connection, the way a cart write does. */
    async function holdUserLock(userId: string): Promise<() => Promise<void>> {
      const client = await context.testApp.pool.connect();
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [userId]);
      return async () => {
        await client.query('COMMIT');
        client.release();
      };
    }

    async function settlesWithin(pending: Promise<object>, milliseconds: number): Promise<boolean> {
      return Promise.race([
        pending.then(() => true),
        new Promise<boolean>((resolve) => {
          setTimeout(() => {
            resolve(false);
          }, milliseconds);
        }),
      ]);
    }

    it('waits for the cart lock before changing the cart, so a cart write cannot interleave', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 2);
      const release = await holdUserLock(user.id);
      const pending = placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }]).then(
        (response) => response,
      );
      expect(await settlesWithin(pending, LOCK_WAIT_MS)).toBe(false);
      await release();
      expect((await pending).status).toBe(HTTP_STATUS.CREATED);
      expect(await cartLines(user.token)).toEqual([]);
    });

    it('rolls the cart back with the order when a concurrent duplicate loses the race', async () => {
      const user = await context.registerCustomer();
      const clientRequestId = randomUUID();
      await api.add(user.token, SHOE_SKU, 4);
      const release = await holdUserLock(user.id);
      const winner = placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }], clientRequestId).then(
        (response) => response,
      );
      const loser = placeOrder(user.token, [{ sku: SHOE_SKU, quantity: 2 }], clientRequestId).then(
        (response) => response,
      );
      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
      await release();
      const statuses = (await Promise.all([winner, loser])).map((response) => response.status);
      expect(statuses.sort()).toEqual([HTTP_STATUS.OK, HTTP_STATUS.CREATED]);
      expect(await cartLines(user.token)).toEqual([[SHOE_SKU, 2]]);
    });
  });
});
