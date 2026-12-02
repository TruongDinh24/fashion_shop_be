import type { CatalogLine } from '../../../src/modules/cart/cart.types.js';

export function catalogLine(overrides: Partial<CatalogLine> = {}): CatalogLine {
  return {
    sku: 'SKU-1',
    productSlug: 'running-shoe',
    productName: 'Running shoe',
    size: '41',
    colorCode: 'black',
    colorLabel: 'Đen',
    imageUrl: 'https://img.example/1.jpg',
    unitPrice: 1_000_000,
    currency: 'VND',
    stockQuantity: 5,
    productStatus: 'active',
    ...overrides,
  };
}

export function catalogOf(...lines: readonly CatalogLine[]): ReadonlyMap<string, CatalogLine> {
  return new Map(lines.map((line) => [line.sku, line]));
}
