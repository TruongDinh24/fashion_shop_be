import { describe, expect, it } from 'vitest';
import {
  CATALOG_LIMITS,
  DEFAULT_LOCALE,
  DEFAULT_PRODUCT_SORT,
  LOCALES,
  PAGINATION,
} from '../../../src/constants/catalog.constants.js';
import { ERROR_MESSAGES } from '../../../src/constants/error-messages.constants.js';
import {
  listProductsQuerySchema,
  productDetailQuerySchema,
  productSlugParamsSchema,
} from '../../../src/modules/products/products.schemas.js';

describe('listProductsQuerySchema', () => {
  it('applies defaults for an empty query', () => {
    const result = listProductsQuerySchema.parse({});

    expect(result).toEqual({
      page: PAGINATION.FIRST_PAGE,
      limit: PAGINATION.DEFAULT_LIMIT,
      sort: DEFAULT_PRODUCT_SORT,
      locale: DEFAULT_LOCALE,
    });
  });

  it.each(LOCALES)('exposes ?lang=%s as locale', (lang) => {
    expect(listProductsQuerySchema.parse({ lang })).toMatchObject({ locale: lang });
  });

  it.each([
    ['unsupported language', { lang: 'fr' }],
    ['upper-case language', { lang: 'EN' }],
    ['empty language', { lang: '' }],
    ['repeated language', { lang: ['vi', 'en'] }],
  ])('rejects %s', (_label, query) => {
    expect(listProductsQuerySchema.safeParse(query).success).toBe(false);
  });

  it('does not leak the raw lang parameter', () => {
    expect(listProductsQuerySchema.parse({ lang: 'en' })).not.toHaveProperty('lang');
  });

  it('coerces numeric strings from the query string', () => {
    const result = listProductsQuerySchema.parse({
      page: '2',
      limit: '50',
      minPrice: '100000',
      maxPrice: '500000',
    });

    expect(result).toMatchObject({ page: 2, limit: 50, minPrice: 100000, maxPrice: 500000 });
  });

  it('trims text filters and keeps the search term', () => {
    const result = listProductsQuerySchema.parse({ q: '  giày chạy bộ  ', size: ' 42 ' });

    expect(result).toMatchObject({ search: 'giày chạy bộ', size: '42' });
  });

  it('accepts every documented filter', () => {
    const result = listProductsQuerySchema.parse({
      category: 'giay-chay-bo',
      brand: 'aeroflex',
      sport: 'chay-bo',
      gender: 'women',
      color: 'Đen',
      sort: 'price_desc',
    });

    expect(result).toMatchObject({
      category: 'giay-chay-bo',
      brand: 'aeroflex',
      sport: 'chay-bo',
      gender: 'women',
      color: 'Đen',
      sort: 'price_desc',
    });
  });

  it.each([
    ['page below 1', { page: '0' }],
    ['non-integer page', { page: '1.5' }],
    ['limit above the maximum', { limit: String(PAGINATION.MAX_LIMIT + 1) }],
    ['limit below 1', { limit: '0' }],
    ['unknown gender', { gender: 'robots' }],
    ['unknown sort', { sort: 'cheapest' }],
    ['negative price', { minPrice: '-1' }],
    ['non-numeric price', { maxPrice: 'abc' }],
    ['price above the integer range', { maxPrice: String(CATALOG_LIMITS.PRICE_MAX + 1) }],
    ['malformed slug filter', { brand: 'Not A Slug' }],
    ['empty search term', { q: '   ' }],
    ['oversized search term', { q: 'x'.repeat(CATALOG_LIMITS.SEARCH_MAX + 1) }],
    ['repeated parameter', { brand: ['a', 'b'] }],
  ])('rejects %s', (_label, query) => {
    expect(listProductsQuerySchema.safeParse(query).success).toBe(false);
  });

  it('rejects minPrice greater than maxPrice', () => {
    const result = listProductsQuerySchema.safeParse({ minPrice: '500', maxPrice: '100' });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(ERROR_MESSAGES.PRICE_RANGE_INVALID);
  });

  it('accepts minPrice equal to maxPrice', () => {
    expect(listProductsQuerySchema.safeParse({ minPrice: '100', maxPrice: '100' }).success).toBe(
      true,
    );
  });
});

describe('productDetailQuerySchema', () => {
  it('defaults to the default locale', () => {
    expect(productDetailQuerySchema.parse({})).toEqual({ locale: DEFAULT_LOCALE });
  });

  it.each(LOCALES)('accepts ?lang=%s', (lang) => {
    expect(productDetailQuerySchema.parse({ lang })).toEqual({ locale: lang });
  });

  it('ignores unrelated query parameters', () => {
    expect(productDetailQuerySchema.parse({ utm_source: 'x' })).toEqual({
      locale: DEFAULT_LOCALE,
    });
  });

  it.each([{ lang: 'fr' }, { lang: ['vi', 'en'] }])('rejects %j', (query) => {
    expect(productDetailQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('productSlugParamsSchema', () => {
  it('accepts a valid slug', () => {
    expect(productSlugParamsSchema.parse({ slug: 'giay-chay-bo-nam-01' })).toEqual({
      slug: 'giay-chay-bo-nam-01',
    });
  });

  it.each(['Upper-Case', 'has space', 'double--dash', '-leading', 'trailing-', ''])(
    'rejects %j',
    (slug) => {
      expect(productSlugParamsSchema.safeParse({ slug }).success).toBe(false);
    },
  );
});
