import { describe, expect, it } from 'vitest';
import {
  brandRequestSchemas,
  createBrandRequestSchemas,
  updateBrandRequestSchemas,
} from '../../../src/modules/admin-catalog/admin-brands.schemas.js';
import {
  categoryRequestSchemas,
  createCategoryRequestSchemas,
  updateCategoryRequestSchemas,
} from '../../../src/modules/admin-catalog/admin-categories.schemas.js';
import {
  colorRequestSchemas,
  createColorRequestSchemas,
  updateColorRequestSchemas,
} from '../../../src/modules/admin-catalog/admin-colors.schemas.js';
import {
  createSportRequestSchemas,
  sportRequestSchemas,
  updateSportRequestSchemas,
} from '../../../src/modules/admin-catalog/admin-sports.schemas.js';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('brand schemas', () => {
  it('accepts a name alone and trims it', () => {
    const result = createBrandRequestSchemas.body.safeParse({ name: '  Nike  ' });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ name: 'Nike' });
  });

  it('accepts an explicit slug and rejects a malformed one', () => {
    expect(
      createBrandRequestSchemas.body.safeParse({ name: 'Nike', slug: 'nike-sb' }).success,
    ).toBe(true);
    expect(
      createBrandRequestSchemas.body.safeParse({ name: 'Nike', slug: 'Nike SB' }).success,
    ).toBe(false);
  });

  it('rejects an empty name, a name that has no letters for the slug, and unknown keys', () => {
    expect(createBrandRequestSchemas.body.safeParse({ name: '   ' }).success).toBe(false);
    expect(createBrandRequestSchemas.body.safeParse({ name: '***' }).success).toBe(false);
    expect(createBrandRequestSchemas.body.safeParse({ name: 'Nike', id: UUID }).success).toBe(
      false,
    );
  });

  it('requires at least one field on update', () => {
    expect(updateBrandRequestSchemas.body.safeParse({}).success).toBe(false);
    expect(updateBrandRequestSchemas.body.safeParse({ name: 'Puma' }).success).toBe(true);
    expect(updateBrandRequestSchemas.body.safeParse({ slug: 'puma' }).success).toBe(true);
  });

  it('reads the id parameter as a uuid and exposes it as `key`', () => {
    expect(brandRequestSchemas.params.safeParse({ id: UUID }).data).toEqual({ key: UUID });
    expect(brandRequestSchemas.params.safeParse({ id: 'nope' }).success).toBe(false);
  });
});

describe('category schemas', () => {
  const vi = { name: 'Giày chạy bộ' };

  it('requires the Vietnamese translation and defaults sortOrder to 0', () => {
    const result = createCategoryRequestSchemas.body.safeParse({ translations: { vi } });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ sortOrder: 0, translations: { vi: { name: vi.name } } });
    expect(createCategoryRequestSchemas.body.safeParse({ translations: {} }).success).toBe(false);
    expect(
      createCategoryRequestSchemas.body.safeParse({ translations: { en: { name: 'Shoes' } } })
        .success,
    ).toBe(false);
  });

  it('accepts a parent id or null and rejects a non-uuid parent', () => {
    expect(
      createCategoryRequestSchemas.body.safeParse({ parentId: UUID, translations: { vi } }).success,
    ).toBe(true);
    expect(
      createCategoryRequestSchemas.body.safeParse({ parentId: null, translations: { vi } }).success,
    ).toBe(true);
    expect(
      createCategoryRequestSchemas.body.safeParse({ parentId: 'giay', translations: { vi } })
        .success,
    ).toBe(false);
  });

  it('rejects a negative or fractional sortOrder', () => {
    expect(
      createCategoryRequestSchemas.body.safeParse({ sortOrder: -1, translations: { vi } }).success,
    ).toBe(false);
    expect(
      createCategoryRequestSchemas.body.safeParse({ sortOrder: 1.5, translations: { vi } }).success,
    ).toBe(false);
  });

  it('merges translation patches on update and lets English be removed with null', () => {
    const removeEnglish = updateCategoryRequestSchemas.body.safeParse({
      translations: { en: null },
    });
    const renameVietnamese = updateCategoryRequestSchemas.body.safeParse({
      translations: { vi: { name: 'Giày' } },
    });

    expect(removeEnglish.success).toBe(true);
    expect(renameVietnamese.success).toBe(true);
  });

  it('refuses to remove the Vietnamese translation and empty updates', () => {
    expect(
      updateCategoryRequestSchemas.body.safeParse({ translations: { vi: null } }).success,
    ).toBe(false);
    expect(updateCategoryRequestSchemas.body.safeParse({}).success).toBe(false);
    expect(updateCategoryRequestSchemas.body.safeParse({ translations: {} }).success).toBe(false);
    expect(updateCategoryRequestSchemas.body.safeParse({ translations: { vi: {} } }).success).toBe(
      false,
    );
  });

  it('allows moving a category to the top level with parentId null', () => {
    expect(updateCategoryRequestSchemas.body.safeParse({ parentId: null }).success).toBe(true);
  });

  it('reads the id parameter as a uuid', () => {
    expect(categoryRequestSchemas.params.safeParse({ id: UUID }).data).toEqual({ key: UUID });
    expect(categoryRequestSchemas.params.safeParse({ id: '1' }).success).toBe(false);
  });
});

describe('sport schemas', () => {
  it('requires the Vietnamese translation', () => {
    expect(
      createSportRequestSchemas.body.safeParse({ translations: { vi: { name: 'Bóng rổ' } } })
        .success,
    ).toBe(true);
    expect(createSportRequestSchemas.body.safeParse({ translations: {} }).success).toBe(false);
    expect(createSportRequestSchemas.body.safeParse({}).success).toBe(false);
  });

  it('accepts an explicit slug per language', () => {
    const result = createSportRequestSchemas.body.safeParse({
      translations: {
        vi: { name: 'Bóng rổ', slug: 'bong-ro' },
        en: { name: 'Basketball', slug: 'basketball' },
      },
    });

    expect(result.success).toBe(true);
  });

  it('merges on update and rejects empty updates', () => {
    expect(
      updateSportRequestSchemas.body.safeParse({ translations: { en: { name: 'Hoops' } } }).success,
    ).toBe(true);
    expect(updateSportRequestSchemas.body.safeParse({}).success).toBe(false);
    expect(updateSportRequestSchemas.body.safeParse({ translations: {} }).success).toBe(false);
  });

  it('reads the id parameter as a uuid', () => {
    expect(sportRequestSchemas.params.safeParse({ id: UUID }).data).toEqual({ key: UUID });
  });
});

describe('color schemas', () => {
  it('accepts a code, an upper-cased hex and labels', () => {
    const result = createColorRequestSchemas.body.safeParse({
      code: 'navy-blue',
      hex: '#1e3a8a',
      labels: { vi: 'Xanh navy', en: 'Navy' },
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ code: 'navy-blue', hex: '#1E3A8A' });
  });

  it('rejects an uppercase or malformed code and a malformed hex', () => {
    const base = { labels: { vi: 'Đen' } };

    expect(createColorRequestSchemas.body.safeParse({ ...base, code: 'Black' }).success).toBe(
      false,
    );
    expect(createColorRequestSchemas.body.safeParse({ ...base, code: 'black color' }).success).toBe(
      false,
    );
    expect(
      createColorRequestSchemas.body.safeParse({ ...base, code: 'black', hex: '111111' }).success,
    ).toBe(false);
    expect(
      createColorRequestSchemas.body.safeParse({ ...base, code: 'black', hex: '#12345' }).success,
    ).toBe(false);
  });

  it('allows a missing or null hex and requires the Vietnamese label', () => {
    expect(
      createColorRequestSchemas.body.safeParse({ code: 'red', labels: { vi: 'Đỏ' } }).success,
    ).toBe(true);
    expect(
      createColorRequestSchemas.body.safeParse({ code: 'red', hex: null, labels: { vi: 'Đỏ' } })
        .success,
    ).toBe(true);
    expect(
      createColorRequestSchemas.body.safeParse({ code: 'red', labels: { en: 'Red' } }).success,
    ).toBe(false);
  });

  it('on update accepts hex, labels, English removal and (for the service to refuse) a code', () => {
    expect(updateColorRequestSchemas.body.safeParse({ hex: '#ff0000' }).success).toBe(true);
    expect(updateColorRequestSchemas.body.safeParse({ hex: null }).success).toBe(true);
    expect(updateColorRequestSchemas.body.safeParse({ labels: { en: null } }).success).toBe(true);
    expect(updateColorRequestSchemas.body.safeParse({ labels: { vi: 'Đỏ tươi' } }).success).toBe(
      true,
    );
    expect(updateColorRequestSchemas.body.safeParse({ code: 'black' }).success).toBe(true);
  });

  it('refuses to remove the Vietnamese label and empty updates', () => {
    expect(updateColorRequestSchemas.body.safeParse({ labels: { vi: null } }).success).toBe(false);
    expect(updateColorRequestSchemas.body.safeParse({}).success).toBe(false);
    expect(updateColorRequestSchemas.body.safeParse({ labels: {} }).success).toBe(false);
  });

  it('reads the code parameter and exposes it as `key`', () => {
    expect(colorRequestSchemas.params.safeParse({ code: 'black' }).data).toEqual({ key: 'black' });
    expect(colorRequestSchemas.params.safeParse({ code: 'Not A Code' }).success).toBe(false);
  });
});
