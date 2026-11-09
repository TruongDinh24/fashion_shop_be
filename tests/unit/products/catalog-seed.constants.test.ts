/**
 * The sample catalog is pure data, so its integrity (both languages everywhere,
 * valid unique slugs, resolvable references) is checked without a database.
 */
import { describe, expect, it } from 'vitest';
import {
  SEED_BRANDS,
  SEED_CATEGORIES,
  SEED_COLORS,
  SEED_PRODUCTS,
  SEED_SPORTS,
  type Localized,
} from '../../../src/constants/catalog-seed.constants.js';
import { DEFAULT_LOCALE, LOCALES, SLUG_PATTERN } from '../../../src/constants/catalog.constants.js';

/** Letters that only occur in Vietnamese (tone marks and the horned/crescent vowels). */
const VIETNAMESE_DIACRITICS =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const MIN_SEED_PRODUCTS = 20;

function duplicates(values: readonly string[]): readonly string[] {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

function expectBothLanguages(text: Localized, what: string): void {
  for (const locale of LOCALES) {
    expect(text[locale].trim(), `${what} [${locale}]`).not.toBe('');
  }
}

describe('sample catalog seed data', () => {
  it('has at least 20 products', () => {
    expect(SEED_PRODUCTS.length).toBeGreaterThanOrEqual(MIN_SEED_PRODUCTS);
  });

  it.each(LOCALES)('has valid, unique product slugs in %s', (locale) => {
    const slugs = SEED_PRODUCTS.map((product) => product.slug[locale]);

    expect(slugs.every((slug) => SLUG_PATTERN.test(slug))).toBe(true);
    expect(duplicates(slugs)).toEqual([]);
  });

  it.each(LOCALES)('has valid, unique category and sport slugs in %s', (locale) => {
    const categorySlugs = SEED_CATEGORIES.map((category) => category.slug[locale]);
    const sportSlugs = SEED_SPORTS.map((sport) => sport.slug[locale]);

    expect([...categorySlugs, ...sportSlugs].every((slug) => SLUG_PATTERN.test(slug))).toBe(true);
    expect(duplicates(categorySlugs)).toEqual([]);
    expect(duplicates(sportSlugs)).toEqual([]);
  });

  it('translates every product into every language', () => {
    for (const product of SEED_PRODUCTS) {
      expectBothLanguages(product.name, product.slug[DEFAULT_LOCALE]);
      expectBothLanguages(product.slug, product.slug[DEFAULT_LOCALE]);
      expectBothLanguages(product.description, product.slug[DEFAULT_LOCALE]);
    }
  });

  it('translates every category, sport and color into every language', () => {
    for (const category of SEED_CATEGORIES) {
      expectBothLanguages(category.name, category.key);
      expectBothLanguages(category.slug, category.key);
    }
    for (const sport of SEED_SPORTS) {
      expectBothLanguages(sport.name, sport.key);
      expectBothLanguages(sport.slug, sport.key);
    }
    for (const color of SEED_COLORS) {
      expectBothLanguages(color.label, color.code);
    }
  });

  it('writes Vietnamese with full diacritics', () => {
    for (const product of SEED_PRODUCTS) {
      expect(product.name.vi, product.name.vi).toMatch(VIETNAMESE_DIACRITICS);
      expect(product.description.vi, product.name.vi).toMatch(VIETNAMESE_DIACRITICS);
    }
    for (const category of SEED_CATEGORIES) {
      expect(category.name.vi).not.toBe(category.name.en);
    }
  });

  it('keeps English free of Vietnamese diacritics', () => {
    const englishTexts = [
      ...SEED_PRODUCTS.flatMap((product) => [product.name.en, product.description.en]),
      ...SEED_CATEGORIES.map((category) => category.name.en),
      ...SEED_SPORTS.map((sport) => sport.name.en),
      ...SEED_COLORS.map((color) => color.label.en),
    ];

    for (const text of englishTexts) {
      expect(text).not.toMatch(VIETNAMESE_DIACRITICS);
    }
  });

  it('only references brands, categories, sports and colors that exist', () => {
    const brandSlugs = new Set(SEED_BRANDS.map((brand) => brand.slug));
    const categoryKeys = new Set(SEED_CATEGORIES.map((category) => category.key));
    const sportKeys = new Set(SEED_SPORTS.map((sport) => sport.key));
    const colorCodes = new Set(SEED_COLORS.map((color) => color.code));

    for (const product of SEED_PRODUCTS) {
      expect(brandSlugs.has(product.brand), product.brand).toBe(true);
      expect(categoryKeys.has(product.category), product.category).toBe(true);
      expect(product.sports.every((key) => sportKeys.has(key))).toBe(true);
      expect(product.colors.every((color) => colorCodes.has(color.code))).toBe(true);
      if (product.premiumColor !== undefined) {
        expect(product.colors.map((color) => color.code)).toContain(product.premiumColor.code);
      }
    }
    for (const category of SEED_CATEGORIES) {
      expect(category.parent === undefined || categoryKeys.has(category.parent)).toBe(true);
    }
  });

  it('lists parent categories before their children', () => {
    const seen = new Set<string>();
    for (const category of SEED_CATEGORIES) {
      expect(category.parent === undefined || seen.has(category.parent), category.key).toBe(true);
      seen.add(category.key);
    }
  });

  it('uses unique stable color codes', () => {
    const codes = SEED_COLORS.map((color) => color.code);

    expect(duplicates(codes)).toEqual([]);
    expect(codes.every((code) => SLUG_PATTERN.test(code))).toBe(true);
  });
});
