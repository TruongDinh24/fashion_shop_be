/** Admin category CRUD (two-level tree) on the real test database. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { CATEGORY_SLUGS, PRODUCT_SLUGS } from '../helpers/catalog-fixtures.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  ADMIN_PATHS,
  adminClient,
  PUBLIC_PATHS,
  UNKNOWN_ID,
  type CategoryJson,
  type ErrorBody,
  type FiltersBody,
  type ItemBody,
  type ListBody,
  type ProductListBody,
} from '../helpers/admin-catalog-api.js';

type CategoryItem = ItemBody<'category', CategoryJson>;

describe('admin categories (real database)', () => {
  const context = useAdminTestContext();

  async function admin() {
    const user = await context.registerAdmin();
    return adminClient(context.testApp.app, user.token);
  }

  async function categoryId(slug: string): Promise<string> {
    const result = await context.testApp.pool.query<{ id: string }>(
      'SELECT id FROM categories WHERE slug = $1',
      [slug],
    );
    return result.rows[0]?.id ?? '';
  }

  async function categoryCount(): Promise<number> {
    const result = await context.testApp.pool.query<{ total: string }>(
      'SELECT count(*) AS total FROM categories',
    );
    return Number(result.rows[0]?.total);
  }

  async function create(body: object): Promise<CategoryJson> {
    const api = await admin();
    const response = await api.post(ADMIN_PATHS.CATEGORIES, body);
    expect(response.status).toBe(HTTP_STATUS.CREATED);
    return (response.body as CategoryItem).data.category;
  }

  it('lists the whole tree flat with parents and counts', async () => {
    const api = await admin();

    const response = await api.get(ADMIN_PATHS.CATEGORIES);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const items = (response.body as ListBody<CategoryJson>).data.items;
    const shoes = items.find((item) => item.slug === CATEGORY_SLUGS.SHOES);
    const running = items.find((item) => item.slug === CATEGORY_SLUGS.RUNNING_SHOES);
    const apparel = items.find((item) => item.slug === CATEGORY_SLUGS.APPAREL);
    expect(items).toHaveLength(3);
    expect(shoes).toMatchObject({ name: 'Giày', parentId: null, childCount: 1, productCount: 0 });
    expect(shoes).not.toHaveProperty('translations');
    expect(running).toMatchObject({ parentId: shoes?.id, childCount: 0, productCount: 3 });
    expect(apparel).toMatchObject({ parentId: null, childCount: 0, productCount: 3 });
  });

  it('gets one category, 404s an unknown id', async () => {
    const api = await admin();
    const id = await categoryId(CATEGORY_SLUGS.APPAREL);

    const found = await api.get(`${ADMIN_PATHS.CATEGORIES}/${id}`);
    const missing = await api.get(`${ADMIN_PATHS.CATEGORIES}/${UNKNOWN_ID}`);

    expect((found.body as CategoryItem).data.category.slug).toBe(CATEGORY_SLUGS.APPAREL);
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect((missing.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_NOT_FOUND);
  });

  it('creates a top-level category from a name alone', async () => {
    const category = await create({ name: 'Phụ kiện' });

    expect(category.parentId).toBeNull();
    expect(category.sortOrder).toBe(0);
    expect(category).toMatchObject({ name: 'Phụ kiện', slug: 'phu-kien' });
    expect(category.productCount).toBe(0);
  });

  it('creates a sub-category with an explicit slug', async () => {
    const parent = await categoryId(CATEGORY_SLUGS.APPAREL);

    const category = await create({
      parentId: parent,
      sortOrder: 5,
      name: 'Áo thun',
      slug: 'ao-thun',
    });

    expect(category).toMatchObject({
      parentId: parent,
      sortOrder: 5,
      name: 'Áo thun',
      slug: 'ao-thun',
    });
  });

  it('answers 422 CATEGORY_PARENT_INVALID for an unknown parent or a parent that is a sub-category', async () => {
    const api = await admin();
    const subCategory = await categoryId(CATEGORY_SLUGS.RUNNING_SHOES);

    const unknown = await api.post(ADMIN_PATHS.CATEGORIES, {
      parentId: UNKNOWN_ID,
      name: 'Mồ côi',
    });
    const tooDeep = await api.post(ADMIN_PATHS.CATEGORIES, {
      parentId: subCategory,
      name: 'Cấp ba',
    });

    expect(unknown.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect((unknown.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_PARENT_INVALID);
    expect((unknown.body as ErrorBody).error.details?.[0]?.path).toBe('parentId');
    expect(tooDeep.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect((tooDeep.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_PARENT_INVALID);
  });

  it('answers 409 CATEGORY_SLUG_TAKEN for a taken slug and creates nothing', async () => {
    const api = await admin();
    const before = await categoryCount();

    const response = await api.post(ADMIN_PATHS.CATEGORIES, {
      name: 'Trùng',
      slug: CATEGORY_SLUGS.SHOES,
    });

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_SLUG_TAKEN);
    expect(await categoryCount()).toBe(before);
  });

  it('rejects the old translations body with 400', async () => {
    const api = await admin();

    const response = await api.post(ADMIN_PATHS.CATEGORIES, {
      translations: { vi: { name: 'Mũ' } },
    });

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('keeps the slug when a name is edited and changes it when asked', async () => {
    const api = await admin();
    const id = await categoryId(CATEGORY_SLUGS.APPAREL);

    const renamed = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${id}`, {
      name: 'Quần áo thể thao',
    });
    const reslugged = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${id}`, {
      slug: 'quan-ao-the-thao',
    });

    expect((renamed.body as CategoryItem).data.category).toMatchObject({
      name: 'Quần áo thể thao',
      slug: CATEGORY_SLUGS.APPAREL,
    });
    expect((reslugged.body as CategoryItem).data.category.slug).toBe('quan-ao-the-thao');
  });

  it('updates sortOrder and moves a childless category under a top-level one and back', async () => {
    const api = await admin();
    const lonely = await create({ name: 'Lẻ loi' });
    const parent = await categoryId(CATEGORY_SLUGS.APPAREL);
    const url = `${ADMIN_PATHS.CATEGORIES}/${lonely.id}`;

    const moved = await api.patch(url, { parentId: parent, sortOrder: 9 });
    const back = await api.patch(url, { parentId: null });

    expect((moved.body as CategoryItem).data.category).toMatchObject({
      parentId: parent,
      sortOrder: 9,
    });
    expect((back.body as CategoryItem).data.category.parentId).toBeNull();
  });

  it('refuses a cycle, a self-parent and a third level with 422', async () => {
    const api = await admin();
    const shoes = await categoryId(CATEGORY_SLUGS.SHOES);
    const running = await categoryId(CATEGORY_SLUGS.RUNNING_SHOES);
    const apparel = await categoryId(CATEGORY_SLUGS.APPAREL);

    // shoes already has a sub-category, so it cannot become a sub-category itself.
    const parentWithChildren = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${shoes}`, {
      parentId: apparel,
    });
    // shoes -> running -> shoes would be a cycle: running is not a top-level category.
    const cycle = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${shoes}`, { parentId: running });
    const selfParent = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${apparel}`, {
      parentId: apparel,
    });
    const thirdLevel = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${apparel}`, {
      parentId: running,
    });

    for (const response of [parentWithChildren, cycle, selfParent, thirdLevel]) {
      expect(response.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_PARENT_INVALID);
    }
    const after = await api.get(`${ADMIN_PATHS.CATEGORIES}/${shoes}`);
    expect((after.body as CategoryItem).data.category.parentId).toBeNull();
  });

  it('lets a sub-category become top-level with parentId null', async () => {
    const api = await admin();
    const running = await categoryId(CATEGORY_SLUGS.RUNNING_SHOES);

    const response = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${running}`, { parentId: null });

    expect((response.body as CategoryItem).data.category.parentId).toBeNull();
  });

  it('answers 409 when a PATCH takes another slug, 404 unknown id, 400 empty body', async () => {
    const api = await admin();
    const id = await categoryId(CATEGORY_SLUGS.APPAREL);

    const taken = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${id}`, {
      slug: CATEGORY_SLUGS.SHOES,
    });
    const missing = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${UNKNOWN_ID}`, { sortOrder: 1 });
    const empty = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${id}`, {});

    expect(taken.status).toBe(HTTP_STATUS.CONFLICT);
    expect((taken.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_SLUG_TAKEN);
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(empty.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('deletes an unused category with 204', async () => {
    const api = await admin();
    const created = await create({ name: 'Tạm' });

    const removed = await api.delete(`${ADMIN_PATHS.CATEGORIES}/${created.id}`);
    const again = await api.get(`${ADMIN_PATHS.CATEGORIES}/${created.id}`);

    expect(removed.status).toBe(HTTP_STATUS.NO_CONTENT);
    expect(again.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('refuses to delete a category with products or with sub-categories: 409 CATEGORY_IN_USE', async () => {
    const api = await admin();
    const withProducts = await categoryId(CATEGORY_SLUGS.APPAREL);
    const withChildren = await categoryId(CATEGORY_SLUGS.SHOES);

    const products = await api.delete(`${ADMIN_PATHS.CATEGORIES}/${withProducts}`);
    const children = await api.delete(`${ADMIN_PATHS.CATEGORIES}/${withChildren}`);

    expect(products.status).toBe(HTTP_STATUS.CONFLICT);
    expect((products.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_IN_USE);
    expect((products.body as ErrorBody).error.details?.map((detail) => detail.path)).toEqual([
      'products',
    ]);
    expect(children.status).toBe(HTTP_STATUS.CONFLICT);
    expect((children.body as ErrorBody).error.details?.map((detail) => detail.path)).toEqual([
      'children',
    ]);
    // The sub-category was not orphaned by the refused delete.
    const running = await categoryId(CATEGORY_SLUGS.RUNNING_SHOES);
    const stillThere = await api.get(`${ADMIN_PATHS.CATEGORIES}/${running}`);
    expect((stillThere.body as CategoryItem).data.category.parentId).toBe(withChildren);
  });

  it('404s deleting an unknown category', async () => {
    const api = await admin();

    const response = await api.delete(`${ADMIN_PATHS.CATEGORIES}/${UNKNOWN_ID}`);

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('shows a renamed category in the public filters and honours its new slug in ?category=', async () => {
    const api = await admin();
    const running = await categoryId(CATEGORY_SLUGS.RUNNING_SHOES);

    await api.patch(`${ADMIN_PATHS.CATEGORIES}/${running}`, {
      name: 'Giày chạy bộ mới',
      slug: 'giay-chay-bo-moi',
    });

    const filters = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);
    const byCategory = await request(context.testApp.app).get(
      `${PUBLIC_PATHS.PRODUCTS}?category=giay-chay-bo-moi`,
    );
    const oldSlug = await request(context.testApp.app).get(
      `${PUBLIC_PATHS.PRODUCTS}?category=${CATEGORY_SLUGS.RUNNING_SHOES}`,
    );

    const shoes = (filters.body as FiltersBody).data.categories.find(
      (category) => category.slug === CATEGORY_SLUGS.SHOES,
    );
    expect(shoes?.children).toContainEqual({
      name: 'Giày chạy bộ mới',
      slug: 'giay-chay-bo-moi',
    });
    expect((byCategory.body as ProductListBody).data.items.map((item) => item.slug)).toContain(
      PRODUCT_SLUGS.RUNNING_SHOE,
    );
    expect((oldSlug.body as ProductListBody).data.pagination.total).toBe(0);
  });
});
