import { describe, expect, it } from 'vitest';
import { sortSizes } from '../../../src/modules/catalog/catalog-sizes.js';

describe('sortSizes', () => {
  it('orders numeric sizes by value, not alphabetically', () => {
    expect(sortSizes(['43', '9', '40', '100'])).toEqual(['9', '40', '43', '100']);
  });

  it('keeps decimal sizes between their neighbours', () => {
    expect(sortSizes(['9', '8.5', '8'])).toEqual(['8', '8.5', '9']);
  });

  it('orders apparel sizes from smallest to largest', () => {
    expect(sortSizes(['XL', 'S', 'XXL', 'M', 'L', 'XS'])).toEqual([
      'XS',
      'S',
      'M',
      'L',
      'XL',
      'XXL',
    ]);
  });

  it('treats apparel sizes case-insensitively', () => {
    expect(sortSizes(['xl', 's', 'M'])).toEqual(['s', 'M', 'xl']);
  });

  it('puts numeric sizes first, then apparel sizes, then everything else', () => {
    expect(sortSizes(['Free', 'M', '42', 'S', '41'])).toEqual(['41', '42', 'S', 'M', 'Free']);
  });

  it('orders unknown sizes alphabetically at the end', () => {
    expect(sortSizes(['One Size', 'Free', 'L'])).toEqual(['L', 'Free', 'One Size']);
  });

  it('returns a new array and leaves the input untouched', () => {
    const input = ['M', 'S'];

    const result = sortSizes(input);

    expect(result).not.toBe(input);
    expect(input).toEqual(['M', 'S']);
  });

  it('returns an empty list for no sizes', () => {
    expect(sortSizes([])).toEqual([]);
  });
});
