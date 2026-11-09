import { describe, expect, it } from 'vitest';
import { slugify, uniqueSlug } from '../../../src/lib/slug.js';

describe('slugify', () => {
  it.each([
    ['Giày chạy bộ Nike Pegasus 40', 'giay-chay-bo-nike-pegasus-40'],
    ['Áo thun thể thao', 'ao-thun-the-thao'],
    ['Đồ tập Đẹp', 'do-tap-dep'],
    ['  Balo & túi  ', 'balo-tui'],
    ['Men’s Running Shoes (2026)', 'men-s-running-shoes-2026'],
    ['already-a-slug', 'already-a-slug'],
    ['UPPER Case', 'upper-case'],
  ])('turns %j into %j', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('returns an empty string when nothing usable remains', () => {
    expect(slugify('!!! ???')).toBe('');
    expect(slugify('')).toBe('');
  });

  it('works on decomposed (NFD) input too', () => {
    expect(slugify('Giày'.normalize('NFD'))).toBe('giay');
  });
});

describe('uniqueSlug', () => {
  it('keeps the base when it is free', () => {
    expect(uniqueSlug('giay-chay-bo', new Set(['giay-tap-gym']))).toBe('giay-chay-bo');
  });

  it('appends -2, then -3 ... on collisions', () => {
    expect(uniqueSlug('giay', new Set(['giay']))).toBe('giay-2');
    expect(uniqueSlug('giay', new Set(['giay', 'giay-2']))).toBe('giay-3');
    expect(uniqueSlug('giay', new Set(['giay', 'giay-3']))).toBe('giay-2');
  });
});
