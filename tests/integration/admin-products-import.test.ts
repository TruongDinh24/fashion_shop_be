/**
 * POST /admin/products/import against the real test database: what gets written, dry run,
 * cell-located 422s, 409 for existing skus, and all-or-nothing writes.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { IMPORT_DETAIL_CODES } from '../../src/constants/admin-product-import.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { ADMIN_PRODUCTS_PATH, useAdminTestContext } from '../helpers/admin-test-context.js';
import type { AdminDetailBody, AdminListBody } from '../helpers/admin-product-payloads.js';
import { BRAND_SLUGS, SPORT_SLUGS } from '../helpers/catalog-fixture-data.js';
import { postImport, type ImportErrorBody, type ImportSuccessBody } from '../helpers/import-api.js';
import {
  buildXlsx,
  IMPORT_FIXTURE,
  productRows,
  validImportSheets,
  variantRows,
  withCell,
} from '../helpers/xlsx-builder.js';

/** Derived from NAME_A by the slug rules. */
const DERIVED_SLUG_A = 'giay-chay-bo-nhap-1';
/** 0-based columns of the products sheet. */
const PRODUCTS_SLUG = 2;
const PRODUCTS_GENDER = 4;
/** 0-based column of the variants color. */
const VARIANTS_COLOR = 3;

describe('admin Excel product import (real database)', () => {
  const context = useAdminTestContext();

  async function productCount(): Promise<number> {
    const result = await context.testApp.pool.query<{ count: string }>(
      'SELECT count(*) AS count FROM products',
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async function adminToken(): Promise<string> {
    return (await context.registerAdmin()).token;
  }

  it('creates every product with its variants, images and sports (201)', async () => {
    const token = await adminToken();
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()), {
      token,
    });

    expect(response.status).toBe(HTTP_STATUS.CREATED);
    const body = response.body as ImportSuccessBody;
    expect(body.data).toMatchObject({
      dryRun: false,
      created: 2,
      products: [
        { key: IMPORT_FIXTURE.KEY_A, row: 2, slug: DERIVED_SLUG_A },
        { key: IMPORT_FIXTURE.KEY_B, row: 3, slug: IMPORT_FIXTURE.SLUG_B },
      ],
    });

    const id = body.data.products?.[0]?.id ?? '';
    const detail = await request(context.testApp.app)
      .get(`${ADMIN_PRODUCTS_PATH}/${id}`)
      .set('Authorization', `Bearer ${token}`);
    const product = (detail.body as AdminDetailBody).data.product;
    expect(product).toMatchObject({
      name: IMPORT_FIXTURE.NAME_A,
      status: 'active',
      basePrice: IMPORT_FIXTURE.BASE_PRICE_A,
      brand: { slug: BRAND_SLUGS.AEROFLEX },
    });
    expect(product.sports.map((sport) => sport.slug).sort()).toEqual(
      [SPORT_SLUGS.RUNNING, SPORT_SLUGS.FOOTBALL].sort(),
    );
    expect(product.variants.map((variant) => [variant.sku, variant.size, variant.price])).toEqual(
      expect.arrayContaining([
        [IMPORT_FIXTURE.SKU_A1, '42', null],
        [IMPORT_FIXTURE.SKU_A2, '43', IMPORT_FIXTURE.PRICE_A2],
      ]),
    );
    expect(product.images.map((image) => [image.url, image.variantSku])).toEqual([
      [IMPORT_FIXTURE.IMAGE_A, null],
      [IMPORT_FIXTURE.IMAGE_A2, IMPORT_FIXTURE.SKU_A2],
    ]);

    const list = await request(context.testApp.app)
      .get(`${ADMIN_PRODUCTS_PATH}?q=Nhập`)
      .set('Authorization', `Bearer ${token}`);
    expect((list.body as AdminListBody).data.items.map((item) => item.slug)).toEqual(
      expect.arrayContaining([DERIVED_SLUG_A, IMPORT_FIXTURE.SLUG_B]),
    );
  });

  it('dry run validates and writes nothing (200)', async () => {
    const before = await productCount();
    const response = await postImport(context.testApp.app, await buildXlsx(validImportSheets()), {
      token: await adminToken(),
      dryRun: true,
    });

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect((response.body as ImportSuccessBody).data).toEqual({
      dryRun: true,
      created: 0,
      valid: true,
      summary: { products: 2, variants: 3, images: 2 },
      warnings: [],
    });
    expect(await productCount()).toBe(before);
  });

  it('answers 422 with the cell of an unknown color and writes nothing', async () => {
    const before = await productCount();
    const variants = withCell(variantRows(), 2, VARIANTS_COLOR, 'purple');
    const response = await postImport(
      context.testApp.app,
      await buildXlsx(validImportSheets({ variants })),
      { token: await adminToken() },
    );

    expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    const body = response.body as ImportErrorBody;
    expect(body.error.code).toBe(ERROR_CODES.IMPORT_VALIDATION_FAILED);
    expect(body.error.details).toEqual([
      expect.objectContaining({
        path: 'variants!D3',
        code: IMPORT_DETAIL_CODES.REFERENCE_NOT_FOUND,
        context: { sheet: 'variants', row: 3, column: 'D', key: IMPORT_FIXTURE.KEY_A },
      }),
    ]);
    expect(await productCount()).toBe(before);
  });

  it('one bad row means zero products (422 on the second product only)', async () => {
    const before = await productCount();
    const products = withCell(productRows(), 2, PRODUCTS_GENDER, 'robot');
    const response = await postImport(
      context.testApp.app,
      await buildXlsx(validImportSheets({ products })),
      { token: await adminToken() },
    );

    expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect((response.body as ImportErrorBody).error.details?.[0]?.path).toBe('products!E3');
    expect(await productCount()).toBe(before);
  });

  it('answers 409 IMPORT_CONFLICT with the rows of skus and slugs already in the database', async () => {
    const token = await adminToken();
    const file = await buildXlsx(validImportSheets());
    expect((await postImport(context.testApp.app, file, { token })).status).toBe(
      HTTP_STATUS.CREATED,
    );
    const before = await productCount();

    const response = await postImport(context.testApp.app, file, { token });

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    const body = response.body as ImportErrorBody;
    expect(body.error.code).toBe(ERROR_CODES.IMPORT_CONFLICT);
    expect(body.error.details?.map((detail) => detail.path)).toEqual([
      'variants!B2',
      'variants!B3',
      'products!C3',
      'variants!B4',
    ]);
    expect(await productCount()).toBe(before);
  });

  it('rolls everything back when an insert fails half-way (all or nothing)', async () => {
    const before = await productCount();
    // P2's explicit slug equals the slug P1 derives from its name: the pre-checks cannot see it,
    // the second INSERT violates the unique slug and the first product must be rolled back.
    const products = withCell(productRows(), 2, PRODUCTS_SLUG, DERIVED_SLUG_A);
    const response = await postImport(
      context.testApp.app,
      await buildXlsx(validImportSheets({ products })),
      { token: await adminToken() },
    );

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect((response.body as ImportErrorBody).error.code).toBe(ERROR_CODES.IMPORT_CONFLICT);
    expect(await productCount()).toBe(before);
  });
});
