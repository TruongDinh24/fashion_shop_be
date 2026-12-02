import { describe, expect, it } from 'vitest';
import { CART_CONSTRAINTS } from '../../src/constants/cart.constants.js';
import { createDatabase } from '../../src/db/client.js';
import { createCartRepository } from '../../src/modules/cart/cart.repository.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import { COLOR_CODES, PRODUCT_SLUGS } from '../helpers/catalog-fixtures.js';

const SHOE_41_BLACK = `${PRODUCT_SLUGS.RUNNING_SHOE}-41-${COLOR_CODES.BLACK}`;
const SHOE_42_WHITE = `${PRODUCT_SLUGS.RUNNING_SHOE}-42-${COLOR_CODES.WHITE}`;
const DRAFT_SKU = `${PRODUCT_SLUGS.DRAFT}-42-${COLOR_CODES.BLACK}`;
const TEE_SKU = `${PRODUCT_SLUGS.GYM_TEE}-S-${COLOR_CODES.BLACK}`;
const SHOE_BASE_PRICE = 1_500_000;
const SHOE_WHITE_PRICE = 1_800_000;
const SHOE_41_STOCK = 5;
const LOCK_HOLD_MS = 40;

describe('cart repository (real database)', () => {
  const context = useAdminTestContext();

  function repository() {
    return createCartRepository({ db: createDatabase(context.testApp.pool) });
  }

  async function countRows(userId: string): Promise<number> {
    const result = await context.testApp.pool.query<{ total: string }>(
      'SELECT count(*) AS total FROM cart_items WHERE user_id = $1',
      [userId],
    );
    return Number(result.rows[0]?.total ?? 0);
  }

  describe('rows', () => {
    it('keeps one row per sku and the latest quantity', async () => {
      const user = await context.registerCustomer();
      const store = repository().open(user.id);
      await store.setQuantity(SHOE_41_BLACK, 2);
      await store.setQuantity(SHOE_41_BLACK, 4);
      expect(await store.listLines()).toEqual([{ sku: SHOE_41_BLACK, quantity: 4 }]);
      expect(await countRows(user.id)).toBe(1);
    });

    it('lists lines in creation order', async () => {
      const user = await context.registerCustomer();
      const store = repository().open(user.id);
      await store.setQuantity(TEE_SKU, 1);
      await store.setQuantity(SHOE_41_BLACK, 1);
      await store.setQuantity(SHOE_42_WHITE, 1);
      await store.setQuantity(TEE_SKU, 3);
      expect((await store.listLines()).map((line) => line.sku)).toEqual([
        TEE_SKU,
        SHOE_41_BLACK,
        SHOE_42_WHITE,
      ]);
    });

    it('removes one line and says whether it existed', async () => {
      const user = await context.registerCustomer();
      const store = repository().open(user.id);
      await store.setQuantity(SHOE_41_BLACK, 1);
      expect(await store.removeLine(SHOE_41_BLACK)).toBe(true);
      expect(await store.removeLine(SHOE_41_BLACK)).toBe(false);
    });

    it('clears only its own user', async () => {
      const first = await context.registerCustomer('first@example.com');
      const second = await context.registerCustomer('second@example.com');
      const repo = repository();
      await repo.open(first.id).setQuantity(SHOE_41_BLACK, 1);
      await repo.open(second.id).setQuantity(SHOE_41_BLACK, 2);
      await repo.open(first.id).clear();
      expect(await repo.open(first.id).listLines()).toEqual([]);
      expect(await repo.open(second.id).listLines()).toEqual([{ sku: SHOE_41_BLACK, quantity: 2 }]);
    });
  });

  describe('constraints', () => {
    const insert = (userId: string, sku: string, quantity: number) =>
      context.testApp.pool.query(
        'INSERT INTO cart_items (user_id, sku, quantity) VALUES ($1, $2, $3)',
        [userId, sku, quantity],
      );

    it.each([0, 100])('rejects a quantity of %i', async (quantity) => {
      const user = await context.registerCustomer();
      await expect(insert(user.id, SHOE_41_BLACK, quantity)).rejects.toThrow(
        CART_CONSTRAINTS.QUANTITY_RANGE,
      );
    });

    it('rejects a second row for the same user and sku', async () => {
      const user = await context.registerCustomer();
      await insert(user.id, SHOE_41_BLACK, 1);
      await expect(insert(user.id, SHOE_41_BLACK, 1)).rejects.toThrow(
        CART_CONSTRAINTS.USER_SKU_UNIQUE,
      );
    });

    it('deletes the rows with their user', async () => {
      const user = await context.registerCustomer();
      await insert(user.id, SHOE_41_BLACK, 1);
      await context.testApp.pool.query('DELETE FROM users WHERE id = $1', [user.id]);
      expect(await countRows(user.id)).toBe(0);
    });

    it('does not tie a row to a variant, so an unknown sku is storable', async () => {
      const user = await context.registerCustomer();
      await insert(user.id, 'NO-SUCH-SKU', 1);
      expect(await countRows(user.id)).toBe(1);
    });
  });

  describe('loadCatalog', () => {
    it('reads stock, price fallback, text and thumbnail of a variant', async () => {
      const store = repository().open((await context.registerCustomer()).id);
      const catalog = await store.loadCatalog([SHOE_41_BLACK, TEE_SKU]);
      expect(catalog.get(SHOE_41_BLACK)).toMatchObject({
        sku: SHOE_41_BLACK,
        productSlug: PRODUCT_SLUGS.RUNNING_SHOE,
        productName: 'Giày chạy bộ Aero 1',
        size: '41',
        colorCode: COLOR_CODES.BLACK,
        colorLabel: 'Đen',
        unitPrice: SHOE_BASE_PRICE,
        currency: 'VND',
        stockQuantity: SHOE_41_STOCK,
        productStatus: 'active',
      });
      expect(catalog.get(SHOE_41_BLACK)?.imageUrl).toEqual(expect.any(String));
      expect(catalog.get(TEE_SKU)?.imageUrl).toBe('https://img.example.com/gym-tee.jpg');
    });

    it('uses the variant price override', async () => {
      const store = repository().open((await context.registerCustomer()).id);
      const catalog = await store.loadCatalog([SHOE_42_WHITE]);
      expect(catalog.get(SHOE_42_WHITE)?.unitPrice).toBe(SHOE_WHITE_PRICE);
    });

    it('reports the status of a draft product and omits unknown skus', async () => {
      const store = repository().open((await context.registerCustomer()).id);
      const catalog = await store.loadCatalog([DRAFT_SKU, 'NO-SUCH-SKU']);
      expect(catalog.get(DRAFT_SKU)?.productStatus).toBe('draft');
      expect(catalog.has('NO-SUCH-SKU')).toBe(false);
    });

    it('answers an empty list without a query', async () => {
      const store = repository().open((await context.registerCustomer()).id);
      expect((await store.loadCatalog([])).size).toBe(0);
    });
  });

  describe('withLock', () => {
    async function runTwoCallbacks(firstUser: string, secondUser: string): Promise<string[]> {
      const repo = repository();
      const events: string[] = [];
      const hold = (name: string) => async (): Promise<void> => {
        events.push(`${name}:start`);
        await new Promise((resolve) => setTimeout(resolve, LOCK_HOLD_MS));
        events.push(`${name}:end`);
      };
      await Promise.all([
        repo.withLock(firstUser, hold('a')),
        repo.withLock(secondUser, hold('b')),
      ]);
      return events;
    }

    it('never interleaves two writers of the same user', async () => {
      const user = await context.registerCustomer();
      const events = await runTwoCallbacks(user.id, user.id);
      const [first] = events;
      const name = first?.split(':')[0] ?? '';
      expect(events.slice(0, 2)).toEqual([`${name}:start`, `${name}:end`]);
    });

    it('lets writers of different users overlap', async () => {
      const first = await context.registerCustomer('one@example.com');
      const second = await context.registerCustomer('two@example.com');
      const events = await runTwoCallbacks(first.id, second.id);
      expect(events.slice(0, 2).every((event) => event.endsWith(':start'))).toBe(true);
    });

    it('hands the callback a store that writes inside the transaction', async () => {
      const user = await context.registerCustomer();
      const repo = repository();
      await expect(
        repo.withLock(user.id, async (store) => {
          await store.setQuantity(SHOE_41_BLACK, 2);
          throw new Error('rollback');
        }),
      ).rejects.toThrow('rollback');
      expect(await repo.open(user.id).listLines()).toEqual([]);
    });
  });
});
