/** GET /admin/catalog/options on the real test database: option lists for the product form. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ADMIN_PRODUCT_SORTS } from '../../src/constants/admin-products.constants.js';
import { PRODUCT_GENDERS, PRODUCT_STATUSES } from '../../src/constants/catalog.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { validCreatePayload } from '../helpers/admin-product-payloads.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  ADMIN_PATHS,
  adminClient,
  PUBLIC_PATHS,
  type FiltersBody,
  type OptionsBody,
} from '../helpers/admin-catalog-api.js';
import {
  BRAND_SLUGS,
  CATEGORY_SLUGS,
  COLOR_CODES,
  SPORT_SLUGS,
} from '../helpers/catalog-fixtures.js';

describe('admin catalog options (real database)', () => {
  const context = useAdminTestContext();

  async function admin() {
    const user = await context.registerAdmin();
    return adminClient(context.testApp.app, user.token);
  }

  async function options(): Promise<OptionsBody['data']> {
    const api = await admin();
    const response = await api.get(ADMIN_PATHS.OPTIONS);
    expect(response.status).toBe(HTTP_STATUS.OK);
    return (response.body as OptionsBody).data;
  }

  it('returns brands with ids, ordered by name', async () => {
    const data = await options();

    expect(data.brands.map((brand) => brand.slug)).toEqual([
      BRAND_SLUGS.AEROFLEX,
      BRAND_SLUGS.STRIDEX,
    ]);
    expect(data.brands[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns the category tree with both languages and the ids parents are set by', async () => {
    const data = await options();

    expect(data.categories.map((category) => category.translations.vi.slug)).toEqual([
      CATEGORY_SLUGS.SHOES,
      CATEGORY_SLUGS.APPAREL,
    ]);
    const shoes = data.categories[0];
    expect(shoes?.translations.en?.name).toBe('Shoes');
    expect(shoes?.children.map((child) => child.translations.vi.slug)).toEqual([
      CATEGORY_SLUGS.RUNNING_SHOES,
    ]);
    expect(data.categories[1]?.children).toEqual([]);
  });

  it('returns every sport, including one without an English translation', async () => {
    const data = await options();

    const slugs = data.sports.map((sport) => sport.translations.vi.slug);
    expect(slugs).toHaveLength(3);
    expect(slugs).toContain(SPORT_SLUGS.BADMINTON);
    expect(
      data.sports.find((sport) => sport.translations.vi.slug === SPORT_SLUGS.BADMINTON)
        ?.translations.en,
    ).toBeNull();
  });

  it('returns colors with swatch and both labels', async () => {
    const data = await options();

    expect(data.colors.map((color) => color.code)).toEqual([
      COLOR_CODES.BLACK,
      COLOR_CODES.BLUE,
      COLOR_CODES.WHITE,
    ]);
    expect(data.colors[0]).toEqual({
      code: COLOR_CODES.BLACK,
      hex: '#111111',
      labels: { vi: 'Đen', en: 'Black' },
    });
  });

  it('returns the sizes in use, numbers first, then S to XL', async () => {
    const data = await options();

    expect(data.sizes).toEqual(['41', '42', 'S', 'M']);
  });

  it('returns the fixed lists: genders, statuses and the admin product sorts', async () => {
    const data = await options();

    expect(data.genders).toEqual([...PRODUCT_GENDERS]);
    expect(data.statuses).toEqual([...PRODUCT_STATUSES]);
    expect(data.sorts).toEqual([...ADMIN_PRODUCT_SORTS]);
  });

  it('offers a brand that no product uses yet, which the public filters hide', async () => {
    const api = await admin();
    await api.post(ADMIN_PATHS.BRANDS, { name: 'Brand New' });

    const data = await options();
    const publicFilters = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);

    expect(data.brands.map((brand) => brand.slug)).toContain('brand-new');
    expect(
      (publicFilters.body as FiltersBody).data.brands.map((brand) => brand.slug),
    ).not.toContain('brand-new');
  });

  it('offers a size that only a draft product uses, which the public filters hide', async () => {
    const api = await admin();
    const created = await api.post(ADMIN_PATHS.PRODUCTS, validCreatePayload());
    expect(created.status).toBe(HTTP_STATUS.CREATED);

    const data = await options();
    const publicFilters = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);

    expect(data.sizes).toContain('43');
    expect((publicFilters.body as FiltersBody).data.sizes).not.toContain('43');
  });
});
