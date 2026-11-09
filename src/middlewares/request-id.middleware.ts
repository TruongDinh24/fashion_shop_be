import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import {
  REQUEST_ID_HEADER,
  REQUEST_ID_MAX_LENGTH,
  REQUEST_ID_PATTERN,
} from '../constants/app.constants.js';

/** Accept an inbound id only if it is short and uses a safe character set. */
export function isValidRequestId(value: string | undefined): value is string {
  return (
    value !== undefined &&
    value.length > 0 &&
    value.length <= REQUEST_ID_MAX_LENGTH &&
    REQUEST_ID_PATTERN.test(value)
  );
}

/**
 * Assign a correlation id to every request.
 * Reuses a valid inbound `x-request-id` header (so ids propagate across
 * services), otherwise generates a UUID. The id is echoed in the response.
 */
export function requestIdMiddleware(): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get(REQUEST_ID_HEADER);
    const requestId = isValidRequestId(incoming) ? incoming : randomUUID();
    req.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  };
}
