import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCALES,
  PRODUCT_GENDERS,
  PRODUCT_SORTS,
} from '../../../src/constants/catalog.constants.js';
import {
  createCatalogService,
  type CatalogService,
} from '../../../src/modules/catalog/catalog.service.js';
import type {
  CatalogFiltersRepository,
  CategoryRow,
  ColorFilterOption,
  FilterOption,
  PriceRange,
} from '../../../src/modules/catalog/catalog.types.js';

const SHOES: CategoryRow = { id: 'c1', parentId: null, name: 'Giày', slug: 'giay' };
const RUNNING: CategoryRow = {
  id: 'c2',
  parentId: 'c1',
  name: 'Giày chạy bộ',
  slug: 'giay-chay-bo',
};
const FOOTBALL: CategoryRow = {
  id: 'c3',
  parentId: 'c1',
  name: 'Giày bóng đá',
  slug: 'giay-bong-da',
};
const APPAREL: CategoryRow = { id: 'c4', parentId: null, name: 'Áo quần', slug: 'ao-quan' };

const BRANDS: readonly FilterOption[] = [{ name: 'Aeroflex', slug: 'aeroflex' }];
const SPORTS: readonly FilterOption[] = [{ name: 'Chạy bộ', slug: 'chay-bo' }];
const COLORS: readonly ColorFilterOption[] = [{ code: 'black', label: 'Đen', hex: '#111111' }];
const PRICE: PriceRange = { min: 90_000, max: 1_800_000 };

describe('catalog service', () => {
  let repository: {
    [Key in keyof CatalogFiltersRepository]: ReturnType<
      typeof vi.fn<CatalogFiltersRepository[Key]>
    >;
  };
  let service: CatalogService;

  beforeEach(() => {
    repository = {
      listCategories: vi.fn<CatalogFiltersRepository['listCategories']>(() =>
        Promise.resolve([SHOES, RUNNING, APPAREL]),
      ),
      listBrands: vi.fn<CatalogFiltersRepository['listBrands']>(() => Promise.resolve(BRANDS)),
      listSports: vi.fn<CatalogFiltersRepository['listSports']>(() => Promise.resolve(SPORTS)),
      listColors: vi.fn<CatalogFiltersRepository['listColors']>(() => Promise.resolve(COLORS)),
      listSizes: vi.fn<CatalogFiltersRepository['listSizes']>(() =>
        Promise.resolve(['M', '42', 'S', '41']),
      ),
      getPriceRange: vi.fn<CatalogFiltersRepository['getPriceRange']>(() => Promise.resolve(PRICE)),
    };
    service = createCatalogService({ filters: repository });
  });

  it.each(LOCALES)('asks for %s text from the translated lists only', async (locale) => {
    await service.getFilters(locale);

    expect(repository.listCategories).toHaveBeenCalledWith(locale);
    expect(repository.listSports).toHaveBeenCalledWith(locale);
    expect(repository.listColors).toHaveBeenCalledWith(locale);
    expect(repository.listBrands).toHaveBeenCalledWith();
    expect(repository.listSizes).toHaveBeenCalledWith();
  });

  it('nests sub-categories under their parent, keeping the repository order', async () => {
    repository.listCategories.mockResolvedValueOnce([SHOES, RUNNING, FOOTBALL, APPAREL]);

    const { categories } = await service.getFilters('vi');

    expect(categories).toEqual([
      {
        name: SHOES.name,
        slug: SHOES.slug,
        children: [
          { name: RUNNING.name, slug: RUNNING.slug },
          { name: FOOTBALL.name, slug: FOOTBALL.slug },
        ],
      },
      { name: APPAREL.name, slug: APPAREL.slug, children: [] },
    ]);
  });

  it('keeps top-level order even when children arrive before their parent', async () => {
    repository.listCategories.mockResolvedValueOnce([RUNNING, APPAREL, SHOES]);

    const { categories } = await service.getFilters('vi');

    expect(categories.map((category) => category.slug)).toEqual([APPAREL.slug, SHOES.slug]);
    expect(categories[1]?.children).toEqual([{ name: RUNNING.name, slug: RUNNING.slug }]);
  });

  it('lists a sub-category as top-level when its parent is not available', async () => {
    repository.listCategories.mockResolvedValueOnce([RUNNING, APPAREL]);

    const { categories } = await service.getFilters('vi');

    expect(categories).toEqual([
      { name: RUNNING.name, slug: RUNNING.slug, children: [] },
      { name: APPAREL.name, slug: APPAREL.slug, children: [] },
    ]);
  });

  it('does not expose internal ids', async () => {
    const { categories } = await service.getFilters('vi');

    expect(JSON.stringify(categories)).not.toContain(SHOES.id);
  });

  it('orders sizes: numbers, then apparel sizes', async () => {
    const { sizes } = await service.getFilters('vi');

    expect(sizes).toEqual(['41', '42', 'S', 'M']);
  });

  it('passes brands, sports, colors and the price range through', async () => {
    const result = await service.getFilters('vi');

    expect(result.brands).toEqual(BRANDS);
    expect(result.sports).toEqual(SPORTS);
    expect(result.colors).toEqual(COLORS);
    expect(result.price).toEqual(PRICE);
  });

  it('keeps a null price range when nothing is for sale', async () => {
    repository.getPriceRange.mockResolvedValueOnce({ min: null, max: null });

    const { price } = await service.getFilters('vi');

    expect(price).toEqual({ min: null, max: null });
  });

  it('lists every gender and sort option the products endpoint accepts', async () => {
    const { genders, sorts } = await service.getFilters('vi');

    expect(genders).toEqual(PRODUCT_GENDERS);
    expect(sorts).toEqual(PRODUCT_SORTS);
  });

  it('propagates a repository failure', async () => {
    repository.listBrands.mockRejectedValueOnce(new Error('db down'));

    await expect(service.getFilters('vi')).rejects.toThrow('db down');
  });
});
