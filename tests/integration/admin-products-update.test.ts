/**
 * PATCH and DELETE /admin/products/:id against the real test database.
 * Fixture product used throughout: the running shoe (3 variants, 2 images, 1 sport, vi + en text).
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import {
  ADMIN_PRODUCTS_PATH,
  PUBLIC_PRODUCTS_PATH,
  useAdminTestContext,
} from '../helpers/admin-test-context.js';
import type { AdminDetailBody, ErrorBody } from '../helpers/admin-product-payloads.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  COLOR_CODES,
  PRODUCT_SLUGS,
  SPORT_SLUGS,
} from '../helpers/catalog-fixture-data.js';

type Product = AdminDetailBody['data']['product'];

const SKU_41_BLACK = `${PRODUCT_SLUGS.RUNNING_SHOE}-41-${COLOR_CODES.BLACK}`;
const SKU_GYM_TEE = `${PRODUCT_SLUGS.GYM_TEE}-S-${COLOR_CODES.BLACK}`;
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

describe('admin product updates (real database)', () => {
  const context = useAdminTestContext();

  async function authHeader(): Promise<string> {
    const admin = await context.registerAdmin();
    return `Bearer ${admin.token}`;
  }

  async function read(id: string): Promise<Product> {
    const response = await request(context.testApp.app)
      .get(`${ADMIN_PRODUCTS_PATH}/${id}`)
      .set('Authorization', await authHeader());
    return (response.body as AdminDetailBody).data.product;
  }

  async function patch(id: string, body: object) {
    return request(context.testApp.app)
      .patch(`${ADMIN_PRODUCTS_PATH}/${id}`)
      .set('Authorization', await authHeader())
      .send(body);
  }

  async function patchOk(slug: string, body: object): Promise<Product> {
    const id = await context.productIdBySlug(slug);
    const response = await patch(id, body);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as AdminDetailBody).data.product;
  }

  describe('PATCH: scalars and relations', () => {
    it('merges scalars and leaves everything else untouched', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      const before = await read(id);

      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        basePrice: 1_600_000,
        gender: 'unisex',
      });

      expect(after).toMatchObject({ basePrice: 1_600_000, gender: 'unisex', status: 'active' });
      expect(after.translations).toEqual(before.translations);
      expect(after.variants).toHaveLength(before.variants.length);
      expect(after.images).toHaveLength(before.images.length);
      expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(
        new Date(before.updatedAt).getTime(),
      );
    });

    it('moves a product between brand and category by slug', async () => {
      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        brand: BRAND_SLUGS.STRIDEX,
        category: CATEGORY_SLUGS.APPAREL,
      });

      expect(after.brand.slug).toBe(BRAND_SLUGS.STRIDEX);
      expect(after.category.slug).toBe(CATEGORY_SLUGS.APPAREL);
    });

    it('publishes a draft and archives it again through status', async () => {
      await patchOk(PRODUCT_SLUGS.DRAFT, { status: 'active' });
      const visible = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${PRODUCT_SLUGS.DRAFT}`,
      );
      expect(visible.status).toBe(HTTP_STATUS.OK);

      await patchOk(PRODUCT_SLUGS.DRAFT, { status: 'archived' });
      const hidden = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${PRODUCT_SLUGS.DRAFT}`,
      );
      expect(hidden.status).toBe(HTTP_STATUS.NOT_FOUND);
    });

    it('replaces the sports (and an empty array clears them)', async () => {
      const replaced = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        sports: [SPORT_SLUGS.FOOTBALL, SPORT_SLUGS.BADMINTON],
      });
      expect(replaced.sports.map((sport) => sport.slug).sort()).toEqual(
        [SPORT_SLUGS.FOOTBALL, SPORT_SLUGS.BADMINTON].sort(),
      );

      const cleared = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, { sports: [] });
      expect(cleared.sports).toEqual([]);
    });
  });

  describe('PATCH: translations', () => {
    it('merges one field and keeps the slug stable when only the name changes', async () => {
      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        translations: { vi: { name: 'Tên hoàn toàn mới' } },
      });

      expect(after.translations.vi).toMatchObject({
        name: 'Tên hoàn toàn mới',
        slug: PRODUCT_SLUGS.RUNNING_SHOE,
        description: 'Giày nhẹ và êm cho chạy đường dài',
      });
      expect(after.translations.en?.name).toBe('Aero 1 Running Shoes');
    });

    it('changes the slug only when one is given explicitly', async () => {
      await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        translations: { vi: { slug: 'aero-1-slug-moi' } },
      });

      const oldUrl = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${PRODUCT_SLUGS.RUNNING_SHOE}`,
      );
      const newUrl = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/aero-1-slug-moi`,
      );
      expect(oldUrl.status).toBe(HTTP_STATUS.NOT_FOUND);
      expect(newUrl.status).toBe(HTTP_STATUS.OK);
    });

    it('adds an English translation (slug derived from its name)', async () => {
      const after = await patchOk(PRODUCT_SLUGS.SOCKS, {
        translations: { en: { name: 'Sports Socks' } },
      });

      expect(after.translations.en).toEqual({
        name: 'Sports Socks',
        slug: 'sports-socks',
        description: '',
      });
    });

    it('needs a name for a brand-new translation (422)', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.SOCKS);

      const response = await patch(id, { translations: { en: { description: 'Only text' } } });

      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      expect((response.body as ErrorBody).error.details?.[0]?.path).toBe('translations.en.name');
      expect((await read(id)).translations.en).toBeNull();
    });

    it('removes the English translation with null', async () => {
      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, { translations: { en: null } });

      expect(after.translations.en).toBeNull();
      expect(after.translations.vi.slug).toBe(PRODUCT_SLUGS.RUNNING_SHOE);
    });
  });

  describe('PATCH: variants and images (replace semantics)', () => {
    it('upserts variants by sku and removes the ones that are missing', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      const before = await read(id);
      const kept = before.variants.find((variant) => variant.sku === SKU_41_BLACK);

      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        variants: [
          {
            sku: SKU_41_BLACK,
            size: '41',
            color: COLOR_CODES.BLACK,
            price: 1_700_000,
            stockQuantity: 9,
          },
          { sku: 'AERO-1-44-BLU', size: '44', color: COLOR_CODES.BLUE, stockQuantity: 2 },
        ],
      });

      expect(after.variants.map((variant) => variant.sku).sort()).toEqual(
        [SKU_41_BLACK, 'AERO-1-44-BLU'].sort(),
      );
      const updated = after.variants.find((variant) => variant.sku === SKU_41_BLACK);
      expect(updated).toMatchObject({ id: kept?.id, price: 1_700_000, stockQuantity: 9 });
    });

    it('clears every variant with an empty array', async () => {
      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, { variants: [] });

      expect(after.variants).toEqual([]);
    });

    it('replaces the images and links one to a variant that is created in the same request', async () => {
      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, {
        variants: [{ sku: 'AERO-1-NEW', size: '40', color: COLOR_CODES.WHITE, stockQuantity: 1 }],
        images: [
          { url: 'products/aero-1/new-1.jpg', position: 5 },
          { url: 'products/aero-1/new-2.jpg', position: 2, variantSku: 'AERO-1-NEW' },
        ],
      });

      expect(after.images.map((image) => image.url)).toEqual([
        'products/aero-1/new-2.jpg',
        'products/aero-1/new-1.jpg',
      ]);
      expect(after.images[0]?.variantSku).toBe('AERO-1-NEW');
      expect(after.images[0]?.variantId).toBe(after.variants[0]?.id);
    });

    it('keeps images when the images key is absent', async () => {
      const after = await patchOk(PRODUCT_SLUGS.RUNNING_SHOE, { variants: [] });

      expect(after.images).toHaveLength(2);
    });
  });

  describe('PATCH: errors and rollback', () => {
    it('answers 404 PRODUCT_NOT_FOUND for an unknown id', async () => {
      const response = await patch(UNKNOWN_ID, { status: 'active' });

      expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.PRODUCT_NOT_FOUND);
    });

    it('answers 409 for a slug used by another product and rolls the other changes back', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      const before = await read(id);

      const response = await patch(id, {
        basePrice: 5_000_000,
        translations: { vi: { slug: PRODUCT_SLUGS.GYM_TEE } },
      });

      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.PRODUCT_SLUG_TAKEN);
      expect(await read(id)).toEqual(before);
    });

    it('answers 409 for a sku used by another product and keeps the old variants', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      const before = await read(id);

      const response = await patch(id, {
        variants: [{ sku: SKU_GYM_TEE, size: '40', color: COLOR_CODES.BLACK, stockQuantity: 1 }],
      });

      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.SKU_ALREADY_EXISTS);
      expect(await read(id)).toEqual(before);
    });

    it('answers 422 for an unknown brand and changes nothing', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      const before = await read(id);

      const response = await patch(id, { basePrice: 5_000_000, brand: 'khong-co' });

      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      expect(await read(id)).toEqual(before);
    });

    it.each([
      ['an empty body', {}],
      ['a client-sent id', { id: UNKNOWN_ID }],
      ['an empty translation patch', { translations: { vi: {} } }],
      ['removing the Vietnamese translation', { translations: { vi: null } }],
      ['a negative price', { basePrice: -5 }],
    ])('answers 400 for %s', async (_label, body) => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);

      const response = await patch(id, body);

      expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    });
  });

  describe('DELETE (soft delete = archive)', () => {
    async function remove(id: string) {
      return request(context.testApp.app)
        .delete(`${ADMIN_PRODUCTS_PATH}/${id}`)
        .set('Authorization', await authHeader());
    }

    it('archives the product: gone from the public API, still readable by admins', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);

      const response = await remove(id);

      expect(response.status).toBe(HTTP_STATUS.OK);
      expect((response.body as AdminDetailBody).data.product).toMatchObject({
        id,
        status: 'archived',
      });
      const publicDetail = await request(context.testApp.app).get(
        `${PUBLIC_PRODUCTS_PATH}/${PRODUCT_SLUGS.RUNNING_SHOE}`,
      );
      expect(publicDetail.status).toBe(HTTP_STATUS.NOT_FOUND);

      const adminView = await read(id);
      expect(adminView.status).toBe('archived');
      expect(adminView.variants).toHaveLength(3);
    });

    it('is idempotent', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);

      const first = await remove(id);
      const second = await remove(id);

      expect(first.status).toBe(HTTP_STATUS.OK);
      expect(second.status).toBe(HTTP_STATUS.OK);
      expect((second.body as AdminDetailBody).data.product.status).toBe('archived');
    });

    it('never deletes rows (order history will reference products)', async () => {
      const id = await context.productIdBySlug(PRODUCT_SLUGS.RUNNING_SHOE);
      await remove(id);

      const rows = await context.testApp.pool.query('SELECT 1 FROM products WHERE id = $1', [id]);

      expect(rows.rowCount).toBe(1);
    });

    it('answers 404 for an unknown id and 400 for a malformed one', async () => {
      const unknown = await remove(UNKNOWN_ID);
      const malformed = await remove('not-a-uuid');

      expect(unknown.status).toBe(HTTP_STATUS.NOT_FOUND);
      expect((unknown.body as ErrorBody).error.code).toBe(ERROR_CODES.PRODUCT_NOT_FOUND);
      expect(malformed.status).toBe(HTTP_STATUS.BAD_REQUEST);
    });
  });
});
