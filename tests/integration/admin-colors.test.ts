/** Admin color CRUD (code is the immutable key; vi/en labels) on the real test database. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { COLOR_CODES } from '../helpers/catalog-fixtures.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  ADMIN_PATHS,
  adminClient,
  PUBLIC_PATHS,
  type ColorJson,
  type ErrorBody,
  type FiltersBody,
  type ItemBody,
  type ListBody,
} from '../helpers/admin-catalog-api.js';

type ColorItem = ItemBody<'color', ColorJson>;

describe('admin colors (real database)', () => {
  const context = useAdminTestContext();

  async function admin() {
    const user = await context.registerAdmin();
    return adminClient(context.testApp.app, user.token);
  }

  async function labelRows(code: string): Promise<number> {
    const result = await context.testApp.pool.query(
      'SELECT 1 FROM color_translations WHERE color_code = $1',
      [code],
    );
    return result.rowCount ?? 0;
  }

  async function create(body: object): Promise<ColorJson> {
    const api = await admin();
    const response = await api.post(ADMIN_PATHS.COLORS, body);
    expect(response.status).toBe(HTTP_STATUS.CREATED);
    return (response.body as ColorItem).data.color;
  }

  it('lists every color with its swatch, labels and number of variants using it', async () => {
    const api = await admin();

    const response = await api.get(ADMIN_PATHS.COLORS);

    expect(response.status).toBe(HTTP_STATUS.OK);
    const items = (response.body as ListBody<ColorJson>).data.items;
    const byCode = new Map(items.map((item) => [item.code, item]));
    expect(items.map((item) => item.code)).toEqual([
      COLOR_CODES.BLACK,
      COLOR_CODES.BLUE,
      COLOR_CODES.WHITE,
    ]);
    expect(byCode.get(COLOR_CODES.BLACK)).toMatchObject({
      hex: '#111111',
      labels: { vi: 'Đen', en: 'Black' },
    });
    expect(byCode.get(COLOR_CODES.BLUE)?.labels.en).toBeNull();
    expect(byCode.get(COLOR_CODES.BLACK)?.variantCount).toBeGreaterThan(0);
  });

  it('gets one color by code and 404s an unknown one', async () => {
    const api = await admin();

    const found = await api.get(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.WHITE}`);
    const missing = await api.get(`${ADMIN_PATHS.COLORS}/ghost`);
    const malformed = await api.get(`${ADMIN_PATHS.COLORS}/Not%20A%20Code`);

    expect((found.body as ColorItem).data.color.labels.vi).toBe('Trắng');
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect((missing.body as ErrorBody).error.code).toBe(ERROR_CODES.COLOR_NOT_FOUND);
    expect(malformed.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('creates a color: hex stored upper-case, English label optional', async () => {
    const vietnameseOnly = await create({
      code: 'teal',
      hex: '#008080',
      labels: { vi: 'Xanh ngọc' },
    });
    const both = await create({
      code: 'navy-blue',
      hex: '#1e3a8a',
      labels: { vi: 'Xanh navy', en: 'Navy' },
    });
    const noHex = await create({ code: 'clear', labels: { vi: 'Trong suốt' } });

    expect(vietnameseOnly).toMatchObject({
      code: 'teal',
      hex: '#008080',
      labels: { vi: 'Xanh ngọc', en: null },
      variantCount: 0,
    });
    expect(both).toMatchObject({ hex: '#1E3A8A', labels: { vi: 'Xanh navy', en: 'Navy' } });
    expect(noHex.hex).toBeNull();
  });

  it('answers 409 COLOR_CODE_TAKEN for a code that exists and leaves its labels untouched', async () => {
    const api = await admin();
    const before = await labelRows(COLOR_CODES.BLACK);

    const response = await api.post(ADMIN_PATHS.COLORS, {
      code: COLOR_CODES.BLACK,
      labels: { vi: 'Đen khác', en: 'Another black' },
    });

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.COLOR_CODE_TAKEN);
    expect(await labelRows(COLOR_CODES.BLACK)).toBe(before);
    const read = await api.get(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLACK}`);
    expect((read.body as ColorItem).data.color.labels.vi).toBe('Đen');
  });

  it('rejects an uppercase code, a malformed hex and a missing Vietnamese label with 400', async () => {
    const api = await admin();

    const code = await api.post(ADMIN_PATHS.COLORS, { code: 'Teal', labels: { vi: 'x' } });
    const hex = await api.post(ADMIN_PATHS.COLORS, {
      code: 'teal',
      hex: '008080',
      labels: { vi: 'x' },
    });
    const label = await api.post(ADMIN_PATHS.COLORS, { code: 'teal', labels: { en: 'Teal' } });

    expect(code.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(hex.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(label.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('updates the swatch and clears it with null', async () => {
    const api = await admin();
    const url = `${ADMIN_PATHS.COLORS}/${COLOR_CODES.WHITE}`;

    const changed = await api.patch(url, { hex: '#fafafa' });
    const cleared = await api.patch(url, { hex: null });

    expect((changed.body as ColorItem).data.color.hex).toBe('#FAFAFA');
    expect((cleared.body as ColorItem).data.color.hex).toBeNull();
  });

  it('edits labels: change Vietnamese, add English, remove English', async () => {
    const api = await admin();
    const url = `${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLUE}`;

    const renamed = await api.patch(url, { labels: { vi: 'Xanh dương đậm' } });
    const added = await api.patch(url, { labels: { en: 'Blue' } });
    const removed = await api.patch(url, { labels: { en: null } });

    expect((renamed.body as ColorItem).data.color.labels).toEqual({
      vi: 'Xanh dương đậm',
      en: null,
    });
    expect((added.body as ColorItem).data.color.labels.en).toBe('Blue');
    expect((removed.body as ColorItem).data.color.labels).toEqual({
      vi: 'Xanh dương đậm',
      en: null,
    });
  });

  it('refuses to change the code with 422 COLOR_CODE_IMMUTABLE but accepts the same code', async () => {
    const api = await admin();
    const url = `${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLACK}`;

    const changed = await api.patch(url, { code: 'jet-black', hex: '#222222' });

    expect(changed.status).toBe(HTTP_STATUS.UNPROCESSABLE_ENTITY);
    expect((changed.body as ErrorBody).error.code).toBe(ERROR_CODES.COLOR_CODE_IMMUTABLE);
    expect((changed.body as ErrorBody).error.details?.[0]?.path).toBe('code');
    // Nothing was written: the swatch is still the fixture's and no `jet-black` appeared.
    const unchanged = await api.get(url);
    expect((unchanged.body as ColorItem).data.color.hex).toBe('#111111');
    const missingNew = await api.get(`${ADMIN_PATHS.COLORS}/jet-black`);
    expect(missingNew.status).toBe(HTTP_STATUS.NOT_FOUND);

    const same = await api.patch(url, { code: COLOR_CODES.BLACK, hex: '#000000' });
    expect(same.status).toBe(HTTP_STATUS.OK);
    expect((same.body as ColorItem).data.color.hex).toBe('#000000');
  });

  it('404s a PATCH of an unknown code and 400s an empty body', async () => {
    const api = await admin();

    const missing = await api.patch(`${ADMIN_PATHS.COLORS}/ghost`, { hex: '#000000' });
    const empty = await api.patch(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLACK}`, {});
    const emptyLabels = await api.patch(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLACK}`, {
      labels: {},
    });

    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(empty.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(emptyLabels.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('deletes an unused color with 204 and its labels go with it', async () => {
    const api = await admin();
    await create({ code: 'teal', labels: { vi: 'Xanh ngọc', en: 'Teal' } });

    const removed = await api.delete(`${ADMIN_PATHS.COLORS}/teal`);
    const again = await api.get(`${ADMIN_PATHS.COLORS}/teal`);

    expect(removed.status).toBe(HTTP_STATUS.NO_CONTENT);
    expect(again.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(await labelRows('teal')).toBe(0);
  });

  it('refuses to delete a color that variants use: 409 COLOR_IN_USE with the count', async () => {
    const api = await admin();

    const response = await api.delete(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLUE}`);

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    const error = (response.body as ErrorBody).error;
    expect(error.code).toBe(ERROR_CODES.COLOR_IN_USE);
    expect(error.details?.[0]?.path).toBe('variants');
    const still = await api.get(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLUE}`);
    expect(still.status).toBe(HTTP_STATUS.OK);
  });

  it('404s deleting an unknown color', async () => {
    const api = await admin();

    const response = await api.delete(`${ADMIN_PATHS.COLORS}/ghost`);

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
  });

  it('shows a renamed label in the public filters, per language', async () => {
    const api = await admin();

    await api.patch(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.WHITE}`, {
      labels: { vi: 'Trắng ngà', en: 'Ivory' },
    });

    const vi = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);
    const en = await request(context.testApp.app).get(`${PUBLIC_PATHS.FILTERS}?lang=en`);
    const labelOf = (body: FiltersBody): string | undefined =>
      body.data.colors.find((color) => color.code === COLOR_CODES.WHITE)?.label;

    expect(labelOf(vi.body as FiltersBody)).toBe('Trắng ngà');
    expect(labelOf(en.body as FiltersBody)).toBe('Ivory');
  });
});
