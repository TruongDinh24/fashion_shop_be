import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { CART_LIMITS, CART_LINE_STATUS } from '../../src/constants/cart.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import { ADMIN_PRODUCTS_PATH } from '../helpers/admin-test-context.js';
import {
  bearer,
  bulkSku,
  CART_ITEMS_PATH,
  CART_PATH,
  cartApi,
  type CartBody,
  type CartErrorBody,
  DRAFT_SKU,
  fillCart,
  insertBulkVariants,
  setStock,
  SHOE_PRICE,
  SHOE_SKU,
  SHOE_STOCK,
  SHOE_WHITE_SKU,
  SOLD_OUT_SKU,
  TEE_SKU,
} from '../helpers/cart-api.js';
import { PRODUCT_SLUGS } from '../helpers/catalog-fixtures.js';

describe('cart API (real database)', () => {
  const context = useAdminTestContext();
  const api = cartApi(context);

  describe('authentication', () => {
    it('answers 401 on every route without a token', async () => {
      const app = context.testApp.app;
      const calls = [
        request(app).get(CART_PATH),
        request(app).post(CART_ITEMS_PATH).send({ sku: SHOE_SKU, quantity: 1 }),
        request(app).patch(`${CART_ITEMS_PATH}/${SHOE_SKU}`).send({ quantity: 1 }),
        request(app).delete(`${CART_ITEMS_PATH}/${SHOE_SKU}`),
        request(app).delete(CART_PATH),
      ];
      const statuses = (await Promise.all(calls)).map((response) => response.status);
      expect(statuses).toEqual(statuses.map(() => HTTP_STATUS.UNAUTHORIZED));
    });
  });

  describe('reading', () => {
    it('describes an empty cart', async () => {
      const user = await context.registerCustomer();
      const response = await api.get(user.token);
      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as CartBody).data).toEqual({
        items: [],
        currency: 'VND',
        subtotal: 0,
        itemCount: 0,
        lineCount: 0,
        hasIssues: false,
      });
    });

    it('prices a line live and fills the product fields', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 2);
      const { data } = (await api.get(user.token)).body as CartBody;
      expect(data.items).toHaveLength(1);
      expect(data.items[0]).toMatchObject({
        sku: SHOE_SKU,
        quantity: 2,
        status: CART_LINE_STATUS.OK,
        available: SHOE_STOCK,
        productSlug: PRODUCT_SLUGS.RUNNING_SHOE,
        unitPrice: SHOE_PRICE,
        lineTotal: SHOE_PRICE * 2,
      });
      expect(data.items[0]?.productName).toEqual(expect.any(String));
      expect(data.items[0]?.colorLabel).toEqual(expect.any(String));
      expect(data).toMatchObject({ subtotal: SHOE_PRICE * 2, itemCount: 2, lineCount: 1 });
      expect(data.hasIssues).toBe(false);
    });
  });

  describe('adding', () => {
    it('creates a line with 201 and grows it with 200', async () => {
      const user = await context.registerCustomer();
      const first = await api.add(user.token, SHOE_SKU, 1);
      const second = await api.add(user.token, SHOE_SKU, 2);
      expect(first.status).toBe(HTTP_STATUS.CREATED);
      expect(second.status).toBe(HTTP_STATUS.OK);
      expect((second.body as CartBody).data.items[0]?.quantity).toBe(3);
    });

    it('refuses an unknown sku and a draft product with 422', async () => {
      const user = await context.registerCustomer();
      for (const sku of ['NO-SUCH-SKU', DRAFT_SKU]) {
        const response = await api.add(user.token, sku, 1);
        expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
        expect((response.body as CartErrorBody).error.code).toBe(ERROR_CODES.CART_ITEM_UNAVAILABLE);
      }
    });

    it('refuses sold-out stock with the available count', async () => {
      const user = await context.registerCustomer();
      const response = await api.add(user.token, SOLD_OUT_SKU, 1);
      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      const body = response.body as CartErrorBody;
      expect(body.error.code).toBe(ERROR_CODES.INSUFFICIENT_STOCK);
      expect(body.error.details?.[0]?.context).toEqual({ requested: 1, available: 0 });
    });

    it('accepts a quantity equal to stock and refuses one more', async () => {
      const user = await context.registerCustomer();
      expect((await api.add(user.token, SHOE_SKU, SHOE_STOCK)).status).toBe(HTTP_STATUS.CREATED);
      const over = await api.add(user.token, SHOE_SKU, 1);
      expect(over.status).toBe(HTTP_STATUS.CONFLICT);
      expect((over.body as CartErrorBody).error.details?.[0]?.context).toEqual({
        requested: SHOE_STOCK + 1,
        available: SHOE_STOCK,
      });
    });

    it('refuses a line that would pass the per-line cap', async () => {
      const user = await context.registerCustomer();
      await setStock(context, SHOE_SKU, CART_LIMITS.MAX_QUANTITY * 2);
      await api.add(user.token, SHOE_SKU, CART_LIMITS.MAX_QUANTITY);
      const response = await api.add(user.token, SHOE_SKU, 1);
      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      expect((response.body as CartErrorBody).error.code).toBe(ERROR_CODES.CART_QUANTITY_LIMIT);
    });

    it.each([
      ['zero', { sku: SHOE_SKU, quantity: 0 }],
      ['above the cap', { sku: SHOE_SKU, quantity: CART_LIMITS.MAX_QUANTITY + 1 }],
      ['fractional', { sku: SHOE_SKU, quantity: 1.5 }],
      ['a string', { sku: SHOE_SKU, quantity: '2' }],
      ['a missing sku', { quantity: 1 }],
      ['a blank sku', { sku: '   ', quantity: 1 }],
      ['an unknown key', { sku: SHOE_SKU, quantity: 1, price: 1 }],
    ])('answers 400 for %s', async (_name, body) => {
      const user = await context.registerCustomer();
      const response = await request(context.testApp.app)
        .post(CART_ITEMS_PATH)
        .set(bearer(user.token))
        .send(body);
      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    });
  });

  describe('changing and removing', () => {
    it('sets the absolute quantity', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 1);
      const response = await api.set(user.token, SHOE_SKU, 4);
      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as CartBody).data.items[0]?.quantity).toBe(4);
    });

    it('answers 404 for a line that is not in the cart', async () => {
      const user = await context.registerCustomer();
      for (const response of [
        await api.set(user.token, SHOE_SKU, 1),
        await api.remove(user.token, SHOE_SKU),
      ]) {
        expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
        expect((response.body as CartErrorBody).error.code).toBe(ERROR_CODES.CART_ITEM_NOT_FOUND);
      }
    });

    it('refuses raising a line above stock but lets a line over stock be lowered', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 3);
      expect((await api.set(user.token, SHOE_SKU, SHOE_STOCK + 1)).status).toBe(
        HTTP_STATUS.CONFLICT,
      );
      await setStock(context, SHOE_SKU, 1);
      const lowered = await api.set(user.token, SHOE_SKU, 2);
      expect(lowered.status).toBe(HTTP_STATUS.OK);
      expect((lowered.body as CartBody).data.items[0]).toMatchObject({
        quantity: 2,
        status: CART_LINE_STATUS.INSUFFICIENT_STOCK,
        available: 1,
      });
    });

    it('removes a line and answers with the cart', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 1);
      await api.add(user.token, TEE_SKU, 1);
      const response = await api.remove(user.token, SHOE_SKU);
      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as CartBody).data.items.map((line) => line.sku)).toEqual([TEE_SKU]);
    });

    it('empties the cart with 204', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 1);
      expect((await api.clear(user.token)).status).toBe(HTTP_STATUS.NO_CONTENT);
      expect(((await api.get(user.token)).body as CartBody).data.lineCount).toBe(0);
    });

    it('rejects a PATCH body with the wrong shape', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 1);
      const response = await request(context.testApp.app)
        .patch(`${CART_ITEMS_PATH}/${SHOE_SKU}`)
        .set(bearer(user.token))
        .send({ quantity: 0, extra: true });
      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    });
  });

  describe('isolation', () => {
    it("never shows or touches another user's cart", async () => {
      const owner = await context.registerCustomer('owner@example.com');
      const stranger = await context.registerCustomer('stranger@example.com');
      await api.add(owner.token, SHOE_SKU, 2);
      expect(((await api.get(stranger.token)).body as CartBody).data.items).toEqual([]);
      expect((await api.remove(stranger.token, SHOE_SKU)).status).toBe(HTTP_STATUS.NOT_FOUND);
      expect((await api.set(stranger.token, SHOE_SKU, 1)).status).toBe(HTTP_STATUS.NOT_FOUND);
      expect(((await api.get(owner.token)).body as CartBody).data.items[0]?.quantity).toBe(2);
    });
  });

  describe('catalog changes after adding', () => {
    it('keeps a line whose product was archived, as unavailable', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_SKU, 2);
      await context.testApp.pool.query("UPDATE products SET status = 'archived' WHERE slug = $1", [
        PRODUCT_SLUGS.RUNNING_SHOE,
      ]);
      const { data } = (await api.get(user.token)).body as CartBody;
      expect(data.items[0]).toMatchObject({
        sku: SHOE_SKU,
        quantity: 2,
        status: CART_LINE_STATUS.UNAVAILABLE,
        unitPrice: null,
        productName: null,
      });
      expect(data).toMatchObject({ subtotal: 0, itemCount: 2, hasIssues: true });
      expect((await api.set(user.token, SHOE_SKU, 1)).status).toBe(HTTP_STATUS.OK);
      expect((await api.remove(user.token, SHOE_SKU)).status).toBe(HTTP_STATUS.OK);
    });

    it('keeps a line whose variant row was deleted', async () => {
      const user = await context.registerCustomer();
      await api.add(user.token, SHOE_WHITE_SKU, 1);
      await context.testApp.pool.query('DELETE FROM product_variants WHERE sku = $1', [
        SHOE_WHITE_SKU,
      ]);
      const { data } = (await api.get(user.token)).body as CartBody;
      expect(data.items[0]).toMatchObject({
        sku: SHOE_WHITE_SKU,
        status: CART_LINE_STATUS.UNAVAILABLE,
        productSlug: null,
      });
    });

    it('survives an admin PATCH that replaces the variants of the product', async () => {
      const user = await context.registerCustomer('buyer@example.com');
      const admin = await context.registerAdmin();
      await api.add(user.token, SHOE_SKU, 1);
      const productId = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      const patch = await request(context.testApp.app)
        .patch(`${ADMIN_PRODUCTS_PATH}/${productId}`)
        .set(bearer(admin.token))
        .send({ variants: [{ sku: 'REPLACED-1', size: '40', color: 'black', stockQuantity: 2 }] });
      expect(patch.status).toBe(HTTP_STATUS.OK);
      const { data } = (await api.get(user.token)).body as CartBody;
      expect(data.items[0]).toMatchObject({
        sku: SHOE_SKU,
        status: CART_LINE_STATUS.UNAVAILABLE,
      });
    });
  });

  describe('line limit', () => {
    it('refuses the 51st line with 422', async () => {
      const user = await context.registerCustomer();
      await insertBulkVariants(context, CART_LIMITS.MAX_LINES + 1);
      await fillCart(context, user.id, CART_LIMITS.MAX_LINES);
      const response = await api.add(user.token, bulkSku(CART_LIMITS.MAX_LINES + 1), 1);
      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      expect((response.body as CartErrorBody).error.code).toBe(ERROR_CODES.CART_LINE_LIMIT);
      expect((await api.add(user.token, bulkSku(1), 1)).status).toBe(HTTP_STATUS.OK);
    });

    it('lets only one of two simultaneous adds take the last free slot', async () => {
      const user = await context.registerCustomer();
      await insertBulkVariants(context, CART_LIMITS.MAX_LINES + 1);
      await fillCart(context, user.id, CART_LIMITS.MAX_LINES - 1);
      const results = await Promise.all([
        api.add(user.token, bulkSku(CART_LIMITS.MAX_LINES), 1),
        api.add(user.token, bulkSku(CART_LIMITS.MAX_LINES + 1), 1),
      ]);
      expect(results.map((response) => response.status).sort()).toEqual([
        HTTP_STATUS.CREATED,
        HTTP_STATUS.UNPROCESSABLE_ENTITY,
      ]);
      const { data } = (await api.get(user.token)).body as CartBody;
      expect(data.lineCount).toBe(CART_LIMITS.MAX_LINES);
    });
  });
});
