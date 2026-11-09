import type { RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { REQUEST_PARTS, RES_LOCALS_KEYS } from '../constants/app.constants.js';
import { zodIssuesToDetails } from '../lib/errors/error-guards.js';
import { ValidationError } from '../lib/errors/http-errors.js';
import type { ErrorDetail } from '../types/api-response.types.js';

/** Zod schemas for the request parts to validate. All are optional. */
export interface RequestSchemas {
  readonly body?: z.ZodType;
  readonly query?: z.ZodType;
  readonly params?: z.ZodType;
}

type InferPart<TSchema> = TSchema extends z.ZodType ? z.output<TSchema> : undefined;

/** Validated (parsed + coerced) request data, keyed by request part. */
export interface ValidatedRequest<TSchemas extends RequestSchemas> {
  readonly body: InferPart<TSchemas['body']>;
  readonly query: InferPart<TSchemas['query']>;
  readonly params: InferPart<TSchemas['params']>;
}

/**
 * Validate `req.body`, `req.query` and `req.params` against zod schemas.
 *
 * Express 5 exposes `req.query` as a getter, so parsed output is NOT written
 * back onto `req`. It is stored (frozen) on `res.locals.validated`; read it
 * with `getValidated(res, schemas)` for full typing.
 *
 * All parts are checked and every issue is reported in a single 400 response.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, res, next) => {
    const sources = { body: req.body as object | undefined, query: req.query, params: req.params };

    const outcomes = REQUEST_PARTS.map((part) => {
      const schema = schemas[part];
      if (schema === undefined) {
        return { part, value: undefined, details: [] as readonly ErrorDetail[] };
      }
      const result = schema.safeParse(sources[part]);
      return result.success
        ? { part, value: result.data, details: [] as readonly ErrorDetail[] }
        : { part, value: undefined, details: zodIssuesToDetails(result.error, part) };
    });

    const details = outcomes.flatMap((outcome) => outcome.details);
    if (details.length > 0) {
      next(new ValidationError({ details }));
      return;
    }

    res.locals[RES_LOCALS_KEYS.VALIDATED] = Object.freeze(
      Object.fromEntries(outcomes.map((outcome) => [outcome.part, outcome.value])),
    );
    next();
  };
}

/** Typed accessor for data stored by `validate()`. */
export function getValidated<TSchemas extends RequestSchemas>(
  res: Response,
  _schemas: TSchemas,
): ValidatedRequest<TSchemas> {
  return res.locals[RES_LOCALS_KEYS.VALIDATED] as ValidatedRequest<TSchemas>;
}
