import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import type { HealthService } from './health.service.js';

export interface HealthController {
  readonly live: RequestHandler;
  readonly ready: RequestHandler;
}

export function createHealthController(service: HealthService): HealthController {
  const live: RequestHandler = (req, res) => {
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(service.getLiveness(), req.requestId));
  };

  // Express 5 forwards rejected promises to the error handler, which
  // renders the 503 DB_UNAVAILABLE envelope.
  const ready: RequestHandler = async (req, res) => {
    const report = await service.checkReadiness();
    res.status(HTTP_STATUS.OK).json(buildSuccessEnvelope(report, req.requestId));
  };

  return Object.freeze({ live, ready });
}
