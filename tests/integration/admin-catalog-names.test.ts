/**
 * Duplicate names on the admin attribute APIs (real test database): brands, categories (across the
 * whole tree) and sports are unique by name, ignoring case and accents. 409 `*_NAME_TAKEN` with a
 * detail on the `name` field.
 */
import { DatabaseError } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  CATALOG_UNIQUE_CONSTRAINTS,
  NAME_FIELD,
  NAME_TAKEN_DETAIL_CODE,
} from '../../src/constants/admin-catalog.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { useAdminTestContext } from '../helpers/admin-test-context.js';
import {
  ADMIN_PATHS,
  adminClient,
  type AdminClient,
  type ErrorBody,
} from '../helpers/admin-catalog-api.js';
import { BRAND_SLUGS, CATEGORY_SLUGS, SPORT_SLUGS } from '../helpers/catalog-fixtures.js';

/** Fixture names (see catalog-fixtures.ts / catalog-fixture-data.ts). */
const FIXTURE_NAMES = Object.freeze({
  BRAND: 'Aeroflex',
  OTHER_BRAND: 'Stridex',
  CATEGORY: 'Giày',
  OTHER_CATEGORY: 'Áo quần',
  SUB_CATEGORY: 'Giày chạy bộ',
  SPORT: 'Chạy bộ',
  OTHER_SPORT: 'Bóng đá',
} as const);

const CONCURRENT_CREATES = 5;

describe('admin catalog duplicate names (real database)', () => {
  const context = useAdminTestContext();

  async function admin(): Promise<AdminClient> {
    const user = await context.registerAdmin();
    return adminClient(context.testApp.app, user.token);
  }

  async function idOf(sql: string, slug: string): Promise<string> {
    const result = await context.testApp.pool.query<{ id: string }>(sql, [slug]);
    return result.rows[0]?.id ?? '';
  }

  /** The pg error a raw statement fails with, or undefined when it succeeds. */
  async function sqlError(
    statement: string,
    params: readonly (string | undefined)[] = [],
  ): Promise<DatabaseError | undefined> {
    try {
      await context.testApp.pool.query(statement, [...params]);
      return undefined;
    } catch (error) {
      return error instanceof DatabaseError ? error : undefined;
    }
  }

  const brandId = (slug: string) => idOf('SELECT id FROM brands WHERE slug = $1', slug);
  const categoryId = (slug: string) => idOf('SELECT id FROM categories WHERE slug = $1', slug);
  const sportId = (slug: string) => idOf('SELECT id FROM sports WHERE slug = $1', slug);

  function expectNameTaken(
    response: { status: number; body: object },
    code: string,
    path: string,
  ): void {
    expect(response.status).toBe(HTTP_STATUS.CONFLICT);
    const body = response.body as ErrorBody;
    expect(body.success).toBe(false);
    expect(body.error.code).toBe(code);
    expect(body.error.details).toEqual([
      expect.objectContaining({ path, code: NAME_TAKEN_DETAIL_CODE }),
    ]);
  }

  describe('brands', () => {
    it.each([
      ['the exact name', FIXTURE_NAMES.BRAND],
      ['a different case', 'AEROFLEX'],
      ['different accents', 'Aéroflèx'],
      ['surrounding spaces (trimmed)', '  aeroflex  '],
    ])('answers 409 BRAND_NAME_TAKEN for %s', async (_label, name) => {
      const api = await admin();

      const response = await api.post(ADMIN_PATHS.BRANDS, { name });

      expectNameTaken(response, ERROR_CODES.BRAND_NAME_TAKEN, NAME_FIELD);
      const count = await context.testApp.pool.query<{ total: string }>(
        'SELECT count(*) AS total FROM brands',
      );
      expect(Number(count.rows[0]?.total)).toBe(2);
    });

    it('rejects a duplicate name even with a free explicit slug', async () => {
      const api = await admin();

      const response = await api.post(ADMIN_PATHS.BRANDS, {
        name: FIXTURE_NAMES.BRAND,
        slug: 'aeroflex-vn',
      });

      expectNameTaken(response, ERROR_CODES.BRAND_NAME_TAKEN, NAME_FIELD);
    });

    it('allows a PATCH that keeps or re-cases the own name', async () => {
      const api = await admin();
      const id = await brandId(BRAND_SLUGS.AEROFLEX);

      const same = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, { name: FIXTURE_NAMES.BRAND });
      const recased = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, { name: 'AeroFlex' });

      expect(same.status).toBe(HTTP_STATUS.OK);
      expect(recased.status).toBe(HTTP_STATUS.OK);
    });

    it('answers 409 when a PATCH renames to another brand name', async () => {
      const api = await admin();
      const id = await brandId(BRAND_SLUGS.STRIDEX);

      const response = await api.patch(`${ADMIN_PATHS.BRANDS}/${id}`, { name: 'aeroflex' });

      expectNameTaken(response, ERROR_CODES.BRAND_NAME_TAKEN, NAME_FIELD);
      const still = await api.get(`${ADMIN_PATHS.BRANDS}/${id}`);
      expect((still.body as { data: { brand: { name: string } } }).data.brand.name).toBe(
        FIXTURE_NAMES.OTHER_BRAND,
      );
    });

    it('lets exactly one of several concurrent identical creates win; the rest get 409', async () => {
      const api = await admin();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENT_CREATES }, () =>
          api.post(ADMIN_PATHS.BRANDS, { name: 'Racer' }),
        ),
      );

      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === HTTP_STATUS.CREATED)).toHaveLength(1);
      const losers = responses.filter((response) => response.status !== HTTP_STATUS.CREATED);
      for (const loser of losers) {
        expect(loser.status).toBe(HTTP_STATUS.CONFLICT);
        expect((loser.body as ErrorBody).error.code).toBe(ERROR_CODES.BRAND_NAME_TAKEN);
      }
    });

    it('enforces the rule in the database with the index the API maps to 409', async () => {
      const error = await sqlError(
        "INSERT INTO brands (name, slug) VALUES ('ÂEROFLEX', 'aeroflex-sql')",
      );

      expect(error?.constraint).toBe(CATALOG_UNIQUE_CONSTRAINTS.BRAND_NAME);
    });
  });

  describe('categories', () => {
    it('answers 409 CATEGORY_NAME_TAKEN for a name that differs only in case and accents', async () => {
      const api = await admin();

      const response = await api.post(ADMIN_PATHS.CATEGORIES, { name: 'GIAY' });

      expectNameTaken(response, ERROR_CODES.CATEGORY_NAME_TAKEN, NAME_FIELD);
      const count = await context.testApp.pool.query<{ total: string }>(
        'SELECT count(*) AS total FROM categories',
      );
      expect(Number(count.rows[0]?.total)).toBe(3);
    });

    it('treats names as unique across the whole tree, not per parent', async () => {
      const api = await admin();
      const apparel = await categoryId(CATEGORY_SLUGS.APPAREL);

      const response = await api.post(ADMIN_PATHS.CATEGORIES, {
        parentId: apparel,
        name: FIXTURE_NAMES.SUB_CATEGORY,
      });

      expectNameTaken(response, ERROR_CODES.CATEGORY_NAME_TAKEN, NAME_FIELD);
    });

    it('allows re-casing the own name and rejects another category name on PATCH', async () => {
      const api = await admin();
      const shoes = await categoryId(CATEGORY_SLUGS.SHOES);

      const own = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${shoes}`, { name: 'GIÀY' });
      const taken = await api.patch(`${ADMIN_PATHS.CATEGORIES}/${shoes}`, {
        name: FIXTURE_NAMES.OTHER_CATEGORY,
      });

      expect(own.status).toBe(HTTP_STATUS.OK);
      expectNameTaken(taken, ERROR_CODES.CATEGORY_NAME_TAKEN, NAME_FIELD);
    });

    it('keeps 409 CATEGORY_SLUG_TAKEN for a taken explicit slug with a free name', async () => {
      const api = await admin();

      const response = await api.post(ADMIN_PATHS.CATEGORIES, {
        name: 'Tên mới',
        slug: CATEGORY_SLUGS.SHOES,
      });

      expect(response.status).toBe(HTTP_STATUS.CONFLICT);
      expect((response.body as ErrorBody).error.code).toBe(ERROR_CODES.CATEGORY_SLUG_TAKEN);
    });

    it('enforces the rule in the database with the index the API maps to 409', async () => {
      const error = await sqlError(
        "INSERT INTO categories (name, slug) VALUES ('GIÀY', 'giay-sql')",
      );

      expect(error?.constraint).toBe(CATALOG_UNIQUE_CONSTRAINTS.CATEGORY_NAME);
    });
  });

  describe('sports', () => {
    it('answers 409 SPORT_NAME_TAKEN for an accent-less duplicate', async () => {
      const api = await admin();

      const response = await api.post(ADMIN_PATHS.SPORTS, { name: 'chay bo' });

      expectNameTaken(response, ERROR_CODES.SPORT_NAME_TAKEN, NAME_FIELD);
    });

    it('allows keeping or re-casing the own name on PATCH, rejects another sport name', async () => {
      const api = await admin();
      const running = await sportId(SPORT_SLUGS.RUNNING);

      const own = await api.patch(`${ADMIN_PATHS.SPORTS}/${running}`, { name: 'CHẠY BỘ' });
      const other = await api.patch(`${ADMIN_PATHS.SPORTS}/${running}`, {
        name: FIXTURE_NAMES.OTHER_SPORT,
      });

      expect(own.status).toBe(HTTP_STATUS.OK);
      expectNameTaken(other, ERROR_CODES.SPORT_NAME_TAKEN, NAME_FIELD);
    });

    it('lets exactly one of several concurrent identical creates win; the rest get 409', async () => {
      const api = await admin();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENT_CREATES }, () =>
          api.post(ADMIN_PATHS.SPORTS, { name: 'Racer' }),
        ),
      );

      expect(responses.filter((response) => response.status === HTTP_STATUS.CREATED)).toHaveLength(
        1,
      );
      for (const loser of responses.filter((response) => response.status !== HTTP_STATUS.CREATED)) {
        expect(loser.status).toBe(HTTP_STATUS.CONFLICT);
        expect((loser.body as ErrorBody).error.code).toBe(ERROR_CODES.SPORT_NAME_TAKEN);
      }
    });

    it('enforces the rule in the database with the mapped index', async () => {
      const error = await sqlError('INSERT INTO sports (name, slug) VALUES ($1, $2)', [
        FIXTURE_NAMES.SPORT.toUpperCase(),
        'sql-dup',
      ]);

      expect(error?.constraint).toBe(CATALOG_UNIQUE_CONSTRAINTS.SPORT_NAME);
    });
  });
});
