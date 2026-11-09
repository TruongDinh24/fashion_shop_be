import { describe, expect, it } from 'vitest';
import { ADMIN_PRODUCT_LIMITS } from '../../../src/constants/admin-products.constants.js';
import { PAGINATION } from '../../../src/constants/catalog.constants.js';
import {
  adminProductIdParamsSchema,
  createProductBodySchema,
  listAdminProductsQuerySchema,
  updateProductBodySchema,
} from '../../../src/modules/admin-products/admin-products.schemas.js';

const VALID_CREATE = {
  gender: 'men',
  basePrice: 1_990_000,
  brand: 'aeroflex',
  category: 'giay-chay-bo',
  translations: { vi: { name: 'Giày chạy bộ Aero 9', description: 'Nhẹ và êm.' } },
} as const;

const VARIANT = { sku: 'AERO-9-42-BLK', size: '42', color: 'black', stockQuantity: 5 } as const;

describe('listAdminProductsQuerySchema', () => {
  it('applies defaults', () => {
    const query = listAdminProductsQuerySchema.parse({});

    expect(query).toEqual({
      page: PAGINATION.FIRST_PAGE,
      limit: PAGINATION.DEFAULT_LIMIT,
      sort: 'newest',
      locale: 'vi',
    });
  });

  it('coerces numbers and exposes q as search and lang as locale', () => {
    const query = listAdminProductsQuerySchema.parse({
      page: '2',
      limit: '5',
      status: 'draft',
      q: ' giay ',
      brand: 'aeroflex',
      category: 'giay',
      sort: 'name',
      lang: 'en',
    });

    expect(query).toEqual({
      page: 2,
      limit: 5,
      status: 'draft',
      search: 'giay',
      brand: 'aeroflex',
      category: 'giay',
      sort: 'name',
      locale: 'en',
    });
  });

  it.each([
    ['unknown status', { status: 'deleted' }],
    ['unknown sort', { sort: 'price_asc' }],
    ['limit above the maximum', { limit: String(PAGINATION.MAX_LIMIT + 1) }],
    ['page zero', { page: '0' }],
    ['unsupported language', { lang: 'fr' }],
    ['malformed slug filter', { brand: 'Not A Slug' }],
  ])('rejects %s', (_label, input) => {
    expect(listAdminProductsQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('createProductBodySchema', () => {
  it('accepts a minimal product and fills the defaults', () => {
    const body = createProductBodySchema.parse(VALID_CREATE);

    expect(body.status).toBe('draft');
    expect(body.sports).toEqual([]);
    expect(body.variants).toEqual([]);
    expect(body.images).toEqual([]);
    expect(body.translations.vi.name).toBe('Giày chạy bộ Aero 9');
    expect(body.translations.en).toBeUndefined();
  });

  it('accepts the full nested payload', () => {
    const result = createProductBodySchema.safeParse({
      ...VALID_CREATE,
      status: 'active',
      translations: {
        vi: { name: 'Giày A', slug: 'giay-a', description: 'Mô tả' },
        en: { name: 'Shoe A', description: 'Description' },
      },
      sports: ['chay-bo', 'gym'],
      variants: [VARIANT, { ...VARIANT, sku: 'AERO-9-43-BLK', size: '43', price: 2_090_000 }],
      images: [
        { url: 'https://cdn.example.com/a.jpg', alt: 'Mặt trước', position: 0 },
        { url: 'products/aero-9/2.jpg', variantSku: VARIANT.sku },
      ],
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['client-sent id', { id: '11111111-1111-4111-8111-111111111111' }],
    ['client-sent createdAt', { createdAt: '2026-01-01T00:00:00Z' }],
    ['client-sent role', { role: 'admin' }],
    ['unknown top-level key', { colour: 'red' }],
  ])('rejects a %s (strict object)', (_label, extra) => {
    expect(createProductBodySchema.safeParse({ ...VALID_CREATE, ...extra }).success).toBe(false);
  });

  it.each([
    ['no vi translation', { translations: { en: { name: 'Shoe' } } }],
    ['empty vi name', { translations: { vi: { name: '   ' } } }],
    ['explicit invalid slug', { translations: { vi: { name: 'Giày', slug: 'Bad Slug!' } } }],
    ['name without a derivable slug', { translations: { vi: { name: '!!!' } } }],
    ['negative price', { basePrice: -1 }],
    ['fractional price', { basePrice: 10.5 }],
    ['price above int range', { basePrice: ADMIN_PRODUCT_LIMITS.INT_MAX + 1 }],
    ['unknown gender', { gender: 'robots' }],
    ['unknown status', { status: 'deleted' }],
    ['duplicate sports', { sports: ['gym', 'gym'] }],
    ['duplicate sku', { variants: [VARIANT, { ...VARIANT, size: '43' }] }],
    ['duplicate size and color', { variants: [VARIANT, { ...VARIANT, sku: 'OTHER-SKU' }] }],
    ['negative stock', { variants: [{ ...VARIANT, stockQuantity: -1 }] }],
    ['negative variant price', { variants: [{ ...VARIANT, price: -5 }] }],
    ['javascript: image url', { images: [{ url: 'javascript:alert(1)' }] }],
    ['data: image url', { images: [{ url: 'data:image/png;base64,AAAA' }] }],
    ['negative image position', { images: [{ url: 'a/b.jpg', position: -1 }] }],
    [
      'too many variants',
      {
        variants: Array.from(
          { length: ADMIN_PRODUCT_LIMITS.MAX_VARIANTS + 1 },
          (_value, index) => ({
            sku: `SKU-${String(index)}`,
            size: String(index),
            color: 'black',
          }),
        ),
      },
    ],
  ])('rejects %s', (_label, override) => {
    expect(createProductBodySchema.safeParse({ ...VALID_CREATE, ...override }).success).toBe(false);
  });

  it('accepts a name whose slug is derivable only when no explicit slug is needed', () => {
    const result = createProductBodySchema.safeParse({
      ...VALID_CREATE,
      translations: { vi: { name: '!!!', slug: 'ban-nhap-1' } },
    });

    expect(result.success).toBe(true);
  });

  it('defaults a variant stock to zero and trims text', () => {
    const body = createProductBodySchema.parse({
      ...VALID_CREATE,
      variants: [{ sku: ' S-1 ', size: ' M ', color: 'black' }],
    });

    expect(body.variants[0]).toMatchObject({ sku: 'S-1', size: 'M', stockQuantity: 0 });
  });
});

describe('updateProductBodySchema', () => {
  it('accepts a partial update', () => {
    expect(updateProductBodySchema.safeParse({ status: 'active' }).success).toBe(true);
    expect(
      updateProductBodySchema.safeParse({ translations: { vi: { description: 'Mới' } } }).success,
    ).toBe(true);
  });

  it('allows removing the English translation but not the default one', () => {
    expect(updateProductBodySchema.safeParse({ translations: { en: null } }).success).toBe(true);
    expect(updateProductBodySchema.safeParse({ translations: { vi: null } }).success).toBe(false);
  });

  it.each([
    ['an empty body', {}],
    ['an empty translations object', { translations: {} }],
    ['an empty translation patch', { translations: { vi: {} } }],
    ['client-sent id', { id: '11111111-1111-4111-8111-111111111111' }],
    ['updatedAt', { updatedAt: '2026-01-01T00:00:00Z' }],
    ['duplicate sku', { variants: [VARIANT, { ...VARIANT, size: '44' }] }],
    ['invalid price', { basePrice: -10 }],
  ])('rejects %s', (_label, body) => {
    expect(updateProductBodySchema.safeParse(body).success).toBe(false);
  });

  it('keeps replacement collections as given (an empty array clears them)', () => {
    const body = updateProductBodySchema.parse({ variants: [], images: [], sports: [] });

    expect(body.variants).toEqual([]);
    expect(body.images).toEqual([]);
    expect(body.sports).toEqual([]);
  });
});

describe('adminProductIdParamsSchema', () => {
  it('requires a uuid', () => {
    expect(
      adminProductIdParamsSchema.safeParse({ id: '11111111-1111-4111-8111-111111111111' }).success,
    ).toBe(true);
    expect(adminProductIdParamsSchema.safeParse({ id: 'giay-chay-bo' }).success).toBe(false);
  });
});
