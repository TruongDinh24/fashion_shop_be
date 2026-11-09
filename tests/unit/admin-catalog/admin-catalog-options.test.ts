import { describe, expect, it, vi } from 'vitest';
import { ADMIN_PRODUCT_SORTS } from '../../../src/constants/admin-products.constants.js';
import { PRODUCT_GENDERS, PRODUCT_STATUSES } from '../../../src/constants/catalog.constants.js';
import type { AdminBrandView } from '../../../src/modules/admin-catalog/admin-brands.types.js';
import type { AdminCategoryView } from '../../../src/modules/admin-catalog/admin-categories.types.js';
import {
  buildCategoryOptionTree,
  createAdminCatalogOptionsService,
} from '../../../src/modules/admin-catalog/admin-catalog-options.service.js';
import type { AdminColorView } from '../../../src/modules/admin-catalog/admin-colors.types.js';
import type { AdminSportView } from '../../../src/modules/admin-catalog/admin-sports.types.js';

const CREATED_AT = new Date('2026-01-01T00:00:00Z');
const SHOES_ID = '11111111-1111-4111-8111-111111111111';
const RUNNING_ID = '22222222-2222-4222-8222-222222222222';
const APPAREL_ID = '33333333-3333-4333-8333-333333333333';
const ORPHAN_ID = '44444444-4444-4444-8444-444444444444';
const MISSING_PARENT_ID = '55555555-5555-4555-8555-555555555555';

function category(
  id: string,
  parentId: string | null,
  viName: string,
  viSlug: string,
): AdminCategoryView {
  return {
    id,
    parentId,
    sortOrder: 0,
    translations: { vi: { name: viName, slug: viSlug }, en: null },
    productCount: 0,
    childCount: 0,
    createdAt: CREATED_AT,
  };
}

describe('buildCategoryOptionTree', () => {
  it('nests sub-categories under their parent and keeps the input order', () => {
    const tree = buildCategoryOptionTree([
      category(SHOES_ID, null, 'Giày', 'giay'),
      category(APPAREL_ID, null, 'Áo quần', 'ao-quan'),
      category(RUNNING_ID, SHOES_ID, 'Giày chạy bộ', 'giay-chay-bo'),
    ]);

    expect(tree.map((node) => node.id)).toEqual([SHOES_ID, APPAREL_ID]);
    expect(tree[0]?.children.map((child) => child.id)).toEqual([RUNNING_ID]);
    expect(tree[1]?.children).toEqual([]);
  });

  it('carries both languages of every node', () => {
    const [node] = buildCategoryOptionTree([
      {
        ...category(SHOES_ID, null, 'Giày', 'giay'),
        translations: {
          vi: { name: 'Giày', slug: 'giay' },
          en: { name: 'Shoes', slug: 'shoes' },
        },
      },
    ]);

    expect(node?.translations.vi).toEqual({ name: 'Giày', slug: 'giay' });
    expect(node?.translations.en).toEqual({ name: 'Shoes', slug: 'shoes' });
  });

  it('lists a sub-category whose parent is missing at the top level so it stays reachable', () => {
    const tree = buildCategoryOptionTree([category(ORPHAN_ID, MISSING_PARENT_ID, 'Lạc', 'lac')]);

    expect(tree.map((node) => node.id)).toEqual([ORPHAN_ID]);
  });
});

describe('admin catalog options service', () => {
  const brand: AdminBrandView = {
    id: SHOES_ID,
    name: 'Aeroflex',
    slug: 'aeroflex',
    productCount: 9,
    createdAt: CREATED_AT,
  };
  const sport: AdminSportView = {
    id: RUNNING_ID,
    translations: { vi: { name: 'Chạy bộ', slug: 'chay-bo' }, en: null },
    productCount: 2,
    createdAt: CREATED_AT,
  };
  const color: AdminColorView = {
    code: 'black',
    hex: '#111111',
    labels: { vi: 'Đen', en: 'Black' },
    variantCount: 4,
    createdAt: CREATED_AT,
  };

  function build(sizes: readonly string[]) {
    return createAdminCatalogOptionsService({
      brands: { list: vi.fn().mockResolvedValue([brand]) },
      categories: {
        list: vi.fn().mockResolvedValue([category(SHOES_ID, null, 'Giày', 'giay')]),
      },
      sports: { list: vi.fn().mockResolvedValue([sport]) },
      colors: { list: vi.fn().mockResolvedValue([color]) },
      sizes: { listSizes: vi.fn().mockResolvedValue(sizes) },
    });
  }

  it('returns everything a product form needs', async () => {
    const options = await build(['42']).getOptions();

    expect(options.brands).toEqual([{ id: SHOES_ID, name: 'Aeroflex', slug: 'aeroflex' }]);
    expect(options.categories).toHaveLength(1);
    expect(options.sports).toEqual([{ id: RUNNING_ID, translations: sport.translations }]);
    expect(options.colors).toEqual([{ code: 'black', hex: '#111111', labels: color.labels }]);
    expect(options.genders).toEqual(PRODUCT_GENDERS);
    expect(options.statuses).toEqual(PRODUCT_STATUSES);
    expect(options.sorts).toEqual(ADMIN_PRODUCT_SORTS);
  });

  it('orders sizes: numbers ascending, then S to XL, then the rest', async () => {
    const options = await build(['XL', '42', 'S', 'Free', '8', 'M']).getOptions();

    expect(options.sizes).toEqual(['8', '42', 'S', 'M', 'XL', 'Free']);
  });
});
