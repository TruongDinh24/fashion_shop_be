/**
 * Checkout and cancellation after the catalog went single-language: names, slug and color label
 * of the order lines come straight from the product rows, and orders carry no `locale`.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX, ROUTES } from '../../src/constants/routes.constants.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import { COLOR_CODES, PRODUCT_SLUGS } from '../helpers/catalog-fixtures.js';

const ORDERS_PATH = `${API_PREFIX}${ROUTES.ORDERS.BASE}`;
const ADMIN_ORDERS_PATH = `${API_PREFIX}${ROUTES.ADMIN_ORDERS.BASE}`;
const SKU = `${PRODUCT_SLUGS.RUNNING_SHOE}-41-${COLOR_CODES.BLACK}`;
const FIXTURE_STOCK = 5;
const QUANTITY = 2;

const SHIPPING = Object.freeze({
  recipientName: 'Nguyễn Văn A',
  phone: '0901234567',
  addressLine: '1 Lê Lợi',
  ward: 'Bến Nghé',
  district: 'Quận 1',
  province: 'TP. Hồ Chí Minh',
} as const);

interface OrderBody {
  readonly data: {
    readonly order: {
      readonly code: string;
      readonly status: string;
      readonly items: readonly {
        readonly sku: string;
        readonly productName: string;
        readonly productSlug: string;
        readonly colorCode: string;
        readonly colorLabel: string;
        readonly unitPrice: number;
        readonly quantity: number;
      }[];
    };
  };
}

describe('orders on a single-language catalog (real database)', () => {
  const context = useAdminTestContext();

  async function stockOf(sku: string): Promise<number> {
    const result = await context.testApp.pool.query<{ stock_quantity: number }>(
      'SELECT stock_quantity FROM product_variants WHERE sku = $1',
      [sku],
    );
    return result.rows[0]?.stock_quantity ?? -1;
  }

  async function place(token: string, query = '') {
    return request(context.testApp.app)
      .post(`${ORDERS_PATH}${query}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ sku: SKU, quantity: QUANTITY }], shipping: SHIPPING });
  }

  it('snapshots the product name, slug and color label of the line, with no locale', async () => {
    const customer = await context.registerCustomer();

    const response = await place(customer.token);

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    const { order } = (response.body as OrderBody).data;
    expect(order).not.toHaveProperty('locale');
    expect(order.items).toEqual([
      expect.objectContaining({
        sku: SKU,
        productName: 'Giày chạy bộ Aero 1',
        productSlug: PRODUCT_SLUGS.RUNNING_SHOE,
        colorCode: COLOR_CODES.BLACK,
        colorLabel: 'Đen',
        unitPrice: 1_500_000,
        quantity: QUANTITY,
      }),
    ]);
    expect(await stockOf(SKU)).toBe(FIXTURE_STOCK - QUANTITY);
  });

  it('ignores a leftover ?lang parameter', async () => {
    const customer = await context.registerCustomer();

    const response = await place(customer.token, '?lang=en');

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    expect((response.body as OrderBody).data.order.items[0]?.productName).toBe(
      'Giày chạy bộ Aero 1',
    );
  });

  it('puts the stock back when an admin cancels the order', async () => {
    const customer = await context.registerCustomer();
    const admin = await context.registerAdmin();
    const placed = await place(customer.token);
    const { code } = (placed.body as OrderBody).data.order;

    const cancelled = await request(context.testApp.app)
      .patch(`${ADMIN_ORDERS_PATH}/${code}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'cancelled' });

    expect(cancelled.status).toBe(HTTP_STATUS.OK);
    expect(await stockOf(SKU)).toBe(FIXTURE_STOCK);
    const detail = await request(context.testApp.app)
      .get(`${ADMIN_ORDERS_PATH}/${code}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(detail.status).toBe(HTTP_STATUS.OK);
    expect((detail.body as { data: { order: object } }).data.order).not.toHaveProperty('locale');
  });
});
