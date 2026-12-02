/**
 * The sample catalog is pure data, so its integrity (non-empty Vietnamese text,
 * valid unique slugs, resolvable references) is checked without a database.
 */
import { describe, expect, it } from 'vitest';
import {
  SEED_BRANDS,
  SEED_CATEGORIES,
  SEED_COLORS,
  SEED_PRODUCTS,
  SEED_SPORTS,
} from '../../../src/constants/catalog-seed.constants.js';
import { SLUG_PATTERN } from '../../../src/constants/catalog.constants.js';

/** Letters that only occur in Vietnamese (tone marks and the horned/crescent vowels). */
const VIETNAMESE_DIACRITICS =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const MIN_SEED_PRODUCTS = 20;

function duplicates(values: readonly string[]): readonly string[] {
  return values.filter((value, index) => values.indexOf(value) !== index);
}

describe('sample catalog seed data', () => {
  it('has at least 20 products', () => {
    expect(SEED_PRODUCTS.length).toBeGreaterThanOrEqual(MIN_SEED_PRODUCTS);
  });

  it('has valid, unique product slugs', () => {
    const slugs = SEED_PRODUCTS.map((product) => product.slug);

    expect(slugs.every((slug) => SLUG_PATTERN.test(slug))).toBe(true);
    expect(duplicates(slugs)).toEqual([]);
  });

  it('has valid, unique category and sport slugs', () => {
    const categorySlugs = SEED_CATEGORIES.map((category) => category.slug);
    const sportSlugs = SEED_SPORTS.map((sport) => sport.slug);

    expect([...categorySlugs, ...sportSlugs].every((slug) => SLUG_PATTERN.test(slug))).toBe(true);
    expect(duplicates(categorySlugs)).toEqual([]);
    expect(duplicates(sportSlugs)).toEqual([]);
  });

  it('has unique names for categories and sports (the admin API enforces it)', () => {
    expect(duplicates(SEED_CATEGORIES.map((category) => category.name))).toEqual([]);
    expect(duplicates(SEED_SPORTS.map((sport) => sport.name))).toEqual([]);
  });

  it('gives every product, category, sport and color a non-empty text', () => {
    for (const product of SEED_PRODUCTS) {
      expect(product.name.trim(), product.slug).not.toBe('');
      expect(product.description.trim(), product.slug).not.toBe('');
    }
    for (const entity of [...SEED_CATEGORIES, ...SEED_SPORTS]) {
      expect(entity.name.trim(), entity.key).not.toBe('');
    }
    for (const color of SEED_COLORS) {
      expect(color.label.trim(), color.code).not.toBe('');
    }
  });

  it('writes Vietnamese with full diacritics', () => {
    for (const product of SEED_PRODUCTS) {
      expect(product.name, product.name).toMatch(VIETNAMESE_DIACRITICS);
      expect(product.description, product.name).toMatch(VIETNAMESE_DIACRITICS);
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
