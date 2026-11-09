import type { SuccessEnvelope } from '../types/api-response.types.js';

/** Wrap a payload in the standard success envelope. */
export function buildSuccessEnvelope<T>(data: T, requestId: string): SuccessEnvelope<T> {
  return Object.freeze({
    success: true,
    data,
    meta: Object.freeze({ requestId }),
  });
}
