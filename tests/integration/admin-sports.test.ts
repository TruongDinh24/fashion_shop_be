/** Admin sport CRUD (vi/en translations) on the real test database. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { PRODUCT_SLUGS, SPORT_SLUGS, SPORT_SLUGS_EN } from '../helpers/catalog-fixtures.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  ADMIN_PATHS,
  adminClient,
  PUBLIC_PATHS,
  UNKNOWN_ID,
  type ErrorBody,
  type FiltersBody,
  type ItemBody,
  type ListBody,
  type ProductListBody,
  type SportJson,
} from '../helpers/admin-catalog-api.js';

type SportItem = ItemBody<'sport', SportJson>;

describe('admin sports (real database)', () => {
  const context = useAdminTestContext();

  async function admin() {
    const user = await context.registerAdmin();
    return adminClient(context.testApp.app, user.token);
  }

  async function sportId(viSlug: string): Promise<string> {
    const result = await context.testApp.pool.query<{ id: string }>(
      "SELECT sport_id AS id FROM sport_translations WHERE locale = 'vi' AND slug = $1",
      [viSlug],
    );
    return result.rows[0]?.id ?? '';
  }

  async function sportCount(): Promise<number> {
    const result = await context.testApp.pool.query<{ total: string }>(
      'SELECT count(*) AS total FROM sports',
    );
    return Number(result.rows[0]?.total);
  }

  async function create(body: object): Promise<SportJson> {
    const api = await admin();
    const response = await api.post(ADMIN_PATHS.SPORTS, body);
    expect(response.status).toBe(HTTP_STATUS.CREATED);
    return (response.body as SportItem).data.sport;
  }

  it('lists every sport with its product count and both languages', async () => {
    const api = await admin();

    const response = await api.get(ADMIN_PATHS.SPORTS);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const items = (response.body as ListBody<SportJson>).data.items;
    const bySlug = new Map(items.map((item) => [item.translations.vi.slug, item]));
    expect(items).toHaveLength(3);
    expect(bySlug.get(SPORT_SLUGS.RUNNING)).toMatchObject({ productCount: 1 });
    expect(bySlug.get(SPORT_SLUGS.RUNNING)?.translations.en?.slug).toBe(SPORT_SLUGS_EN.RUNNING);
    expect(bySlug.get(SPORT_SLUGS.BADMINTON)?.translations.en).toBeNull();
  });

  it('gets one sport and 404s an unknown id', async () => {
    const api = await admin();
    const id = await sportId(SPORT_SLUGS.FOOTBALL);

    const found = await api.get(`${ADMIN_PATHS.SPORTS}/${id}`);
    const missing = await api.get(`${ADMIN_PATHS.SPORTS}/${UNKNOWN_ID}`);

    expect((found.body as SportItem).data.sport.translations.vi.slug).toBe(SPORT_SLUGS.FOOTBALL);
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect((missing.body as ErrorBody).error.code).toBe(ERROR_CODES.SPORT_NOT_FOUND);
  });

  it('creates a sport from a Vietnamese name (slug derived), with an optional English one', async () => {
    const vietnameseOnly = await create({ translations: { vi: { name: 'Bóng rổ' } } });
    const both = await create({
      translations: { vi: { name: 'Bơi lội' }, en: { name: 'Swimming', slug: 'swimming' } },
    });

    expect(vietnameseOnly.translations.vi).toEqual({ name: 'Bóng rổ', slug: 'bong-ro' });
    expect(vietnameseOnly.translations.en).toBeNull();
    expect(vietnameseOnly.productCount).toBe(0);
    expect(both.translations.en).toEqual({ name: 'Swimming', slug: 'swimming' });
  });

  it('adds a numeric suffix to a derived slug that is taken, 409 for an explicit one', async () => {
    const api = await admin();

    const suffixed = await create({ translations: { vi: { name: 'Chạy bộ' } } });
    const explicit = await api.post(ADMIN_PATHS.SPORTS, {
      translations: { vi: { name: 'Khác', slug: SPORT_SLUGS.RUNNING } },
    });

    expect(suffixed.translations.vi.slug).toBe(`${SPORT_SLUGS.RUNNING}-2`);
    expect(explicit.status).toBe(HTTP_STATUS.CONFLICT);
    expect((explicit.body as ErrorBody).error.code).toBe(ERROR_CODES.SPORT_SLUG_TAKEN);
  });

  it('rolls back the whole create when the English slug is taken (no partial sport)', async () => {
    const api = await admin();
    const before = await sportCount();

    const response = await api.post(ADMIN_PATHS.SPORTS, {
      translations: {
        vi: { name: 'Quần vợt' },
        en: { name: 'Clash', slug: SPORT_SLUGS_EN.RUNNING },
      },
    });

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect(await sportCount()).toBe(before);
  });

  it('merges translation patches and adds or removes the English one', async () => {
    const api = await admin();
    const created = await create({ translations: { vi: { name: 'Golf' } } });
    const url = `${ADMIN_PATHS.SPORTS}/${created.id}`;

    const renamed = await api.patch(url, { translations: { vi: { name: 'Gôn' } } });
    const withoutName = await api.patch(url, { translations: { en: { slug: 'golf' } } });
    const added = await api.patch(url, { translations: { en: { name: 'Golf' } } });
    const removed = await api.patch(url, { translations: { en: null } });

    expect((renamed.body as SportItem).data.sport.translations.vi).toEqual({
      name: 'Gôn',
      slug: 'golf',
    });
    expect(withoutName.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect((added.body as SportItem).data.sport.translations.en).toEqual({
      name: 'Golf',
      slug: 'golf',
    });
    expect((removed.body as SportItem).data.sport.translations.en).toBeNull();
  });

  it('answers 409 when a PATCH takes another slug, 404 unknown id, 400 for an empty or missing body', async () => {
    const api = await admin();
    const id = await sportId(SPORT_SLUGS.FOOTBALL);

    const taken = await api.patch(`${ADMIN_PATHS.SPORTS}/${id}`, {
      translations: { vi: { slug: SPORT_SLUGS.RUNNING } },
    });
    const missing = await api.patch(`${ADMIN_PATHS.SPORTS}/${UNKNOWN_ID}`, {
      translations: { vi: { name: 'x' } },
    });
    const empty = await api.patch(`${ADMIN_PATHS.SPORTS}/${id}`, {});
    const emptyTranslations = await api.patch(`${ADMIN_PATHS.SPORTS}/${id}`, { translations: {} });

    expect(taken.status).toBe(HTTP_STATUS.CONFLICT);
    expect((taken.body as ErrorBody).error.code).toBe(ERROR_CODES.SPORT_SLUG_TAKEN);
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(empty.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(emptyTranslations.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('deletes an unused sport with 204', async () => {
    const api = await admin();
    const created = await create({ translations: { vi: { name: 'Tạm' } } });

    const removed = await api.delete(`${ADMIN_PATHS.SPORTS}/${created.id}`);
    const again = await api.get(`${ADMIN_PATHS.SPORTS}/${created.id}`);

    expect(removed.status).toBe(HTTP_STATUS.NO_CONTENT);
    expect(again.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('refuses to delete a sport that products use: 409 SPORT_IN_USE, links untouched', async () => {
    const api = await admin();
    const id = await sportId(SPORT_SLUGS.BADMINTON);

    const response = await api.delete(`${ADMIN_PATHS.SPORTS}/${id}`);

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.SPORT_IN_USE);
    const links = await context.testApp.pool.query(
      'SELECT 1 FROM product_sports WHERE sport_id = $1',
      [id],
    );
    expect(links.rowCount).toBe(1);
  });

  it('404s deleting an unknown sport', async () => {
    const api = await admin();

    const response = await api.delete(`${ADMIN_PATHS.SPORTS}/${UNKNOWN_ID}`);

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('shows a renamed sport in the public filters and honours its new slug in ?sport=', async () => {
    const api = await admin();
    const id = await sportId(SPORT_SLUGS.RUNNING);

    await api.patch(`${ADMIN_PATHS.SPORTS}/${id}`, {
      translations: { vi: { name: 'Chạy đường dài', slug: 'chay-duong-dai' } },
    });

    const filters = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);
    const bySport = await request(context.testApp.app).get(
      `${PUBLIC_PATHS.PRODUCTS}?sport=chay-duong-dai`,
    );

    expect((filters.body as FiltersBody).data.sports).toContainEqual({
      name: 'Chạy đường dài',
      slug: 'chay-duong-dai',
    });
    expect((bySport.body as ProductListBody).data.items.map((item) => item.slug)).toEqual([
      PRODUCT_SLUGS.RUNNING_SHOE,
    ]);
  });
});
