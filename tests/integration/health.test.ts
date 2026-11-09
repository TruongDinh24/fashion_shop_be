/**
 * Integration tests against the real `postgres-test` service from
 * docker-compose.yml (see TEST_DATABASE_URL). Start it first:
 *   docker compose up -d postgres-test
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REQUEST_ID_HEADER } from '../../src/constants/app.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { pingDatabase } from '../../src/db/health.js';
import { stubPoolQuery } from '../helpers/pool-stub.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const LIVE_PATH = `${API_PREFIX}/health/live`;
const READY_PATH = `${API_PREFIX}/health/ready`;

describe('health endpoints (real database)', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = createTestApp();
    const isReachable = await pingDatabase(testApp.pool, { timeoutMs: 5_000 });
    if (!isReachable) {
      throw new Error(
        'postgres-test is not reachable. Run `docker compose up -d postgres-test` and check TEST_DATABASE_URL.',
      );
    }
  });

  afterAll(async () => {
    await testApp.pool.end();
  });

  it('GET /health/live -> 200', async () => {
    const response = await request(testApp.app).get(LIVE_PATH);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toMatchObject({
      success: true,
      data: { status: 'ok', uptime: expect.any(Number) as number },
    });
  });

  it('GET /health/ready -> 200 with a live database', async () => {
    const response = await request(testApp.app).get(READY_PATH);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toMatchObject({
      success: true,
      data: { status: 'ok', checks: { database: 'ok' } },
    });
  });

  it('GET /health/ready -> 503 DB_UNAVAILABLE when the pool fails', async () => {
    const restore = stubPoolQuery(testApp.pool, () =>
      Promise.reject(new Error('connection refused')),
    );

    const response = await request(testApp.app).get(READY_PATH);
    restore();

    expect(response.status).toBe(HTTP_STATUS.SERVICE_UNAVAILABLE);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: ERROR_CODES.DB_UNAVAILABLE },
    });
  });

  it('unknown route -> 404 envelope', async () => {
    const response = await request(testApp.app).get(`${API_PREFIX}/nope`);

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: ERROR_CODES.NOT_FOUND, requestId: expect.any(String) as string },
    });
  });

  it('malformed JSON -> 400', async () => {
    const response = await request(testApp.app)
      .post(LIVE_PATH)
      .set('Content-Type', 'application/json')
      .send('{"oops"');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.INVALID_JSON } });
  });

  it('echoes x-request-id', async () => {
    const response = await request(testApp.app).get(LIVE_PATH).set(REQUEST_ID_HEADER, 'it-req-1');

    expect(response.headers[REQUEST_ID_HEADER]).toBe('it-req-1');
  });
});
