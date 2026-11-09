import { HEALTH_STATUS } from '../../constants/app.constants.js';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import { pingDatabase, type QueryablePool } from '../../db/health.js';
import { ServiceUnavailableError } from '../../lib/errors/http-errors.js';
import type { AppLogger } from '../../lib/logger.js';

export interface LivenessReport {
  readonly status: typeof HEALTH_STATUS.OK;
  readonly uptime: number;
}

export interface ReadinessReport {
  readonly status: typeof HEALTH_STATUS.OK;
  readonly checks: {
    readonly database: typeof HEALTH_STATUS.OK;
  };
}

export interface HealthService {
  getLiveness(): LivenessReport;
  /** @throws ServiceUnavailableError (DB_UNAVAILABLE) when the DB does not answer. */
  checkReadiness(): Promise<ReadinessReport>;
}

export interface HealthServiceDependencies {
  readonly pool: QueryablePool;
  readonly dbTimeoutMs: number;
  readonly logger: AppLogger;
  /** Injected for testability; defaults to `process.uptime`. */
  readonly uptime?: () => number;
}

export function createHealthService(deps: HealthServiceDependencies): HealthService {
  const uptime = deps.uptime ?? (() => process.uptime());

  return Object.freeze({
    getLiveness: (): LivenessReport => ({ status: HEALTH_STATUS.OK, uptime: uptime() }),

    checkReadiness: async (): Promise<ReadinessReport> => {
      const isDatabaseUp = await pingDatabase(deps.pool, {
        timeoutMs: deps.dbTimeoutMs,
        logger: deps.logger,
      });
      if (!isDatabaseUp) {
        throw new ServiceUnavailableError({
          code: ERROR_CODES.DB_UNAVAILABLE,
          message: ERROR_MESSAGES.DB_UNAVAILABLE,
        });
      }
      return { status: HEALTH_STATUS.OK, checks: { database: HEALTH_STATUS.OK } };
    },
  });
}
