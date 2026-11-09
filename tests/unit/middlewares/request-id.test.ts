import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { REQUEST_ID_HEADER, REQUEST_ID_MAX_LENGTH } from '../../../src/constants/app.constants.js';
import {
  isValidRequestId,
  requestIdMiddleware,
} from '../../../src/middlewares/request-id.middleware.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function buildApp(): Express {
  const app = express();
  app.use(requestIdMiddleware());
  app.get('/', (req, res) => {
    res.json({ requestId: req.requestId });
  });
  return app;
}

describe('isValidRequestId', () => {
  it.each([['abc-123'], ['trace_id.1:2'], ['a'.repeat(REQUEST_ID_MAX_LENGTH)]])(
    'accepts %s',
    (value) => {
      expect(isValidRequestId(value)).toBe(true);
    },
  );

  it.each([
    [undefined],
    [''],
    ['a'.repeat(REQUEST_ID_MAX_LENGTH + 1)],
    ['has space'],
    ['<script>'],
    ['line\nbreak'],
  ])('rejects %s', (value) => {
    expect(isValidRequestId(value)).toBe(false);
  });
});

describe('requestIdMiddleware', () => {
  it('reuses a valid inbound x-request-id and echoes it back', async () => {
    const response = await request(buildApp()).get('/').set(REQUEST_ID_HEADER, 'upstream-id-1');

    expect(response.headers[REQUEST_ID_HEADER]).toBe('upstream-id-1');
    expect(response.body).toEqual({ requestId: 'upstream-id-1' });
  });

  it('generates a UUID when the header is missing', async () => {
    const response = await request(buildApp()).get('/');

    expect(response.headers[REQUEST_ID_HEADER]).toMatch(UUID_PATTERN);
    expect(response.body).toEqual({ requestId: response.headers[REQUEST_ID_HEADER] });
  });

  it('replaces an invalid inbound header with a UUID', async () => {
    const response = await request(buildApp())
      .get('/')
      .set(REQUEST_ID_HEADER, 'bad id with spaces');

    expect(response.headers[REQUEST_ID_HEADER]).toMatch(UUID_PATTERN);
  });
});
