import { Router } from 'express';
import { ROUTES } from '../../constants/routes.constants.js';
import type { QueryablePool } from '../../db/health.js';
import type { AppLogger } from '../../lib/logger.js';
import { createHealthController } from './health.controller.js';
import { createHealthService } from './health.service.js';

export interface HealthRouterDependencies {
  readonly pool: QueryablePool;
  readonly dbTimeoutMs: number;
  readonly logger: AppLogger;
}

/** Liveness and readiness probes. Mounted at `${API_PREFIX}/health`. */
export function createHealthRouter(deps: HealthRouterDependencies): Router {
  const controller = createHealthController(createHealthService(deps));
  const router = Router();

  router.get(ROUTES.HEALTH.LIVE, controller.live);
  router.get(ROUTES.HEALTH.READY, controller.ready);

  return router;
}
