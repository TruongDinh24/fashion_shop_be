/**
 * Express type augmentation.
 * `requestId` is assigned by the request-id middleware, which is the first
 * middleware in the chain, so it is always present in downstream handlers.
 */
import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
  }
}
