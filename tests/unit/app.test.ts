import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { REQUEST_ID_HEADER } from '../../src/constants/app.constants.js';
import { ERROR_CODES } from '../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../src/constants/http-status.constants.js';
import { API_PREFIX } from '../../src/constants/routes.constants.js';
import { OK_QUERY_RESULT, stubPoolQuery } from '../helpers/pool-stub.js';
import { createTestApp, type TestApp } from '../helpers/test-app.js';

const LIVE_PATH = `${API_PREFIX}/health/live`;
const READY_PATH = `${API_PREFIX}/health/ready`;

/** App wiring tests with a stubbed pool: no database required. */
describe('createApp (stubbed database)', () => {
  let testApp: TestApp | undefined;

  function build(): TestApp {
    testApp = createTestApp();
    return testApp;
  }

  afterEach(async () => {
    await testApp?.pool.end();
    testApp = undefined;
  });

  it('GET /health/live returns 200 with uptime', async () => {
    const { app } = build();

    const response = await request(app).get(LIVE_PATH);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toMatchObject({
      success: true,
      data: { status: 'ok', uptime: expect.any(Number) as number },
    });
  });

  it('GET /health/ready returns 200 when the database answers', async () => {
    const { app, pool } = build();
    stubPoolQuery(pool, () => Promise.resolve(OK_QUERY_RESULT));

    const response = await request(app).get(READY_PATH);

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toMatchObject({ data: { status: 'ok', checks: { database: 'ok' } } });
  });

  it('GET /health/ready returns 503 DB_UNAVAILABLE when the database fails', async () => {
    const { app, pool } = build();
    stubPoolQuery(pool, () => Promise.reject(new Error('down')));

    const response = await request(app).get(READY_PATH);

    expect(response.status).toBe(HTTP_STATUS.SERVICE_UNAVAILABLE);
    expect(response.body).toMatchObject({
      success: false,
      error: { code: ERROR_CODES.DB_UNAVAILABLE },
    });
  });

  it('returns a 404 envelope for unknown routes', async () => {
    const { app } = build();

    const response = await request(app).get('/does-not-exist');

    expect(response.status).toBe(HTTP_STATUS.NOT_FOUND);
    expect(response.body).toMatchObject({ success: false, error: { code: ERROR_CODES.NOT_FOUND } });
  });

  it('returns 400 INVALID_JSON for malformed JSON', async () => {
    const { app } = build();

    const response = await request(app)
      .post(LIVE_PATH)
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    expect(response.body).toMatchObject({ error: { code: ERROR_CODES.INVALID_JSON } });
  });

  it('does not expose x-powered-by and echoes x-request-id', async () => {
    const { app } = build();

    const response = await request(app).get(LIVE_PATH).set(REQUEST_ID_HEADER, 'abc-123');

    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers[REQUEST_ID_HEADER]).toBe('abc-123');
  });
});
