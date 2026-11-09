import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ERROR_CODES } from '../../../src/constants/error-codes.constants.js';
import { HTTP_STATUS } from '../../../src/constants/http-status.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import { errorHandlerMiddleware } from '../../../src/middlewares/error-handler.middleware.js';
import { requestIdMiddleware } from '../../../src/middlewares/request-id.middleware.js';
import { getValidated, validate } from '../../../src/middlewares/validate.middleware.js';
import type { ErrorDetail } from '../../../src/types/api-response.types.js';
import { buildTestConfig } from '../../helpers/test-app.js';

const schemas = {
  params: z.object({ id: z.coerce.number().int().positive() }),
  query: z.object({ verbose: z.stringbool().default(false) }),
  body: z.object({ name: z.string().min(1) }),
} as const;

function buildApp(): Express {
  const app = express();
  app.use(requestIdMiddleware());
  app.use(express.json());
  app.post('/items/:id', validate(schemas), (_req, res) => {
    const validated = getValidated(res, schemas);
    res.json({
      id: validated.params.id,
      verbose: validated.query.verbose,
      name: validated.body.name,
      frozen: Object.isFrozen(validated),
    });
  });
  app.get('/only-query', validate({ query: z.object({ q: z.string() }) }), (_req, res) => {
    const validated = getValidated(res, { query: z.object({ q: z.string() }) });
    // `body` is undefined (not validated) and is therefore dropped by JSON.
    res.json({ q: validated.query.q, body: validated.body });
  });
  app.use(errorHandlerMiddleware({ logger: createLogger(buildTestConfig()), isProduction: true }));
  return app;
}

interface ErrorBody {
  readonly error: { readonly code: string; readonly details: readonly ErrorDetail[] };
}

describe('validate middleware', () => {
  it('stores parsed and coerced data on res.locals', async () => {
    const response = await request(buildApp())
      .post('/items/42?verbose=true')
      .send({ name: 'Shirt' });

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toEqual({ id: 42, verbose: true, name: 'Shirt', frozen: true });
  });

  it('leaves unvalidated parts undefined', async () => {
    const response = await request(buildApp()).get('/only-query?q=hello');

    expect(response.status).toBe(HTTP_STATUS.OK);
    expect(response.body).toEqual({ q: 'hello' });
  });

  it('reports issues from every part in one 400 response', async () => {
    const response = await request(buildApp()).post('/items/abc?verbose=nope').send({ name: '' });

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    const body = response.body as ErrorBody;
    expect(body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    const paths = body.error.details.map((detail) => detail.path);
    expect(paths).toEqual(expect.arrayContaining(['body.name', 'query.verbose', 'params.id']));
  });

  it('fails validation when the body is missing', async () => {
    const response = await request(buildApp()).post('/items/1');

    expect(response.status).toBe(HTTP_STATUS.BAD_REQUEST);
    const body = response.body as ErrorBody;
    expect(body.error.details.map((detail) => detail.path)).toContain('body');
  });
});
