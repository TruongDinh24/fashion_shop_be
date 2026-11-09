import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, LOCALES } from '../../../src/constants/catalog.constants.js';
import { catalogFiltersQuerySchema } from '../../../src/modules/catalog/catalog.schemas.js';

describe('catalogFiltersQuerySchema', () => {
  it('defaults to the default language', () => {
    expect(catalogFiltersQuerySchema.parse({})).toEqual({ locale: DEFAULT_LOCALE });
  });

  it.each(LOCALES)('exposes ?lang=%s as locale', (lang) => {
    expect(catalogFiltersQuerySchema.parse({ lang })).toEqual({ locale: lang });
  });

  it.each([
    ['unsupported language', { lang: 'fr' }],
    ['upper-case language', { lang: 'EN' }],
    ['empty language', { lang: '' }],
    ['repeated language', { lang: ['vi', 'en'] }],
  ])('rejects %s', (_label, query) => {
    expect(catalogFiltersQuerySchema.safeParse(query).success).toBe(false);
  });

  it('ignores parameters it does not know', () => {
    expect(catalogFiltersQuerySchema.parse({ lang: 'en', page: '3' })).toEqual({ locale: 'en' });
  });
});
