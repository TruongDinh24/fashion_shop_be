/** Admin color CRUD (code is the immutable key, one label) on the real test database. */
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

  async function create(body: object): Promise<ColorJson> {
    const api = await admin();
    const response = await api.post(ADMIN_PATHS.COLORS, body);
    expect(response.status).toBe(HTTP_STATUS.CREATED);
    return (response.body as ColorItem).data.color;
  }

  it('lists every color with its swatch, label and number of variants using it', async () => {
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
    expect(byCode.get(COLOR_CODES.BLACK)).toMatchObject({ hex: '#111111', label: 'Đen' });
    expect(byCode.get(COLOR_CODES.BLACK)).not.toHaveProperty('labels');
    expect(byCode.get(COLOR_CODES.BLACK)?.variantCount).toBeGreaterThan(0);
  });

  it('gets one color by code and 404s an unknown one', async () => {
    const api = await admin();

    const found = await api.get(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.WHITE}`);
    const missing = await api.get(`${ADMIN_PATHS.COLORS}/ghost`);
    const malformed = await api.get(`${ADMIN_PATHS.COLORS}/Not%20A%20Code`);

    expect((found.body as ColorItem).data.color.label).toBe('Trắng');
    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect((missing.body as ErrorBody).error.code).toBe(ERROR_CODES.COLOR_NOT_FOUND);
    expect(malformed.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('creates a color: hex stored upper-case and optional', async () => {
    const teal = await create({ code: 'teal', hex: '#008080', label: 'Xanh ngọc' });
    const navy = await create({ code: 'navy-blue', hex: '#1e3a8a', label: 'Xanh navy' });
    const noHex = await create({ code: 'clear', label: 'Trong suốt' });

    expect(teal).toMatchObject({
      code: 'teal',
      hex: '#008080',
      label: 'Xanh ngọc',
      variantCount: 0,
    });
    expect(navy).toMatchObject({ hex: '#1E3A8A', label: 'Xanh navy' });
    expect(noHex.hex).toBeNull();
  });

  it('answers 409 COLOR_CODE_TAKEN for a code that exists and leaves its label untouched', async () => {
    const api = await admin();

    const response = await api.post(ADMIN_PATHS.COLORS, {
      code: COLOR_CODES.BLACK,
      label: 'Đen khác',
    });

    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.COLOR_CODE_TAKEN);
    const read = await api.get(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLACK}`);
    expect((read.body as ColorItem).data.color.label).toBe('Đen');
  });

  it('rejects an uppercase code, a malformed hex, a missing label and the old labels object with 400', async () => {
    const api = await admin();

    const code = await api.post(ADMIN_PATHS.COLORS, { code: 'Teal', label: 'x' });
    const hex = await api.post(ADMIN_PATHS.COLORS, { code: 'teal', hex: '008080', label: 'x' });
    const label = await api.post(ADMIN_PATHS.COLORS, { code: 'teal' });
    const labels = await api.post(ADMIN_PATHS.COLORS, { code: 'teal', labels: { vi: 'x' } });

    expect(code.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(hex.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(label.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(labels.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('updates the swatch and clears it with null', async () => {
    const api = await admin();
    const url = `${ADMIN_PATHS.COLORS}/${COLOR_CODES.WHITE}`;

    const changed = await api.patch(url, { hex: '#fafafa' });
    const cleared = await api.patch(url, { hex: null });

    expect((changed.body as ColorItem).data.color.hex).toBe('#FAFAFA');
    expect((cleared.body as ColorItem).data.color.hex).toBeNull();
  });

  it('edits the label', async () => {
    const api = await admin();
    const url = `${ADMIN_PATHS.COLORS}/${COLOR_CODES.BLUE}`;

    const renamed = await api.patch(url, { label: 'Xanh dương đậm' });

    expect(renamed.status).toBe(HTTP_STATUS.OK);
    expect((renamed.body as ColorItem).data.color.label).toBe('Xanh dương đậm');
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

    expect(missing.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(empty.status).toBe(HTTP_STATUS.BAD_REQUEST);
  });

  it('deletes an unused color with 204', async () => {
    const api = await admin();
    await create({ code: 'teal', label: 'Xanh ngọc' });

    const removed = await api.delete(`${ADMIN_PATHS.COLORS}/teal`);
    const again = await api.get(`${ADMIN_PATHS.COLORS}/teal`);

    expect(removed.status).toBe(HTTP_STATUS.NO_CONTENT);
    expect(again.status).toBe(HTTP_STATUS.NOT_FOUND);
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

  it('shows a renamed label in the public filters', async () => {
    const api = await admin();

    await api.patch(`${ADMIN_PATHS.COLORS}/${COLOR_CODES.WHITE}`, { label: 'Trắng ngà' });

    const filters = await request(context.testApp.app).get(PUBLIC_PATHS.FILTERS);
    const labelOf = (body: FiltersBody): string | undefined =>
      body.data.colors.find((color) => color.code === COLOR_CODES.WHITE)?.label;

    expect(labelOf(filters.body as FiltersBody)).toBe('Trắng ngà');
  });
});
