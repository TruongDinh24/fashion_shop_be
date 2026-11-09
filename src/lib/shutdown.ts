import { EXIT_CODES, SHUTDOWN_SIGNALS, type ShutdownSignal } from '../constants/app.constants.js';
import { LOG_MESSAGES } from '../constants/error-messages.constants.js';
import type { AppLogger } from './logger.js';

type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];

/** Resource that can be closed asynchronously (e.g. pg Pool). */
export interface Closable {
  end(): Promise<void>;
}

/** Minimal surface of an http.Server needed to stop accepting connections. */
export interface ClosableServer {
  close(callback: (error?: Error) => void): void;
}

export interface ShutdownDependencies {
  readonly server: ClosableServer;
  readonly pool: Closable;
  readonly logger: AppLogger;
  readonly timeoutMs: number;
  /** Injected for testability; defaults to `process.exit`. */
  readonly exit?: (code: ExitCode) => void;
}

export interface ShutdownOptions {
  readonly reason: string;
  readonly exitCode?: ExitCode;
}

/** Idempotent graceful-shutdown function. */
export type Shutdown = (options: ShutdownOptions) => Promise<void>;

function closeServer(server: ClosableServer): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error === undefined) {
        resolve();
        return;
      }
      reject(error);
    });
  });
}

/**
 * Build a graceful shutdown routine:
 *   1. stop accepting new connections and wait for in-flight requests
 *   2. drain the database pool
 *   3. exit; force-exit with failure if it takes longer than `timeoutMs`
 * Subsequent calls return the in-progress shutdown promise.
 */
export function createShutdown(deps: ShutdownDependencies): Shutdown {
  const exit = deps.exit ?? ((code: ExitCode) => process.exit(code));
  let inFlight: Promise<void> | undefined;

  const run = async ({ reason, exitCode = EXIT_CODES.SUCCESS }: ShutdownOptions): Promise<void> => {
    deps.logger.info({ reason }, LOG_MESSAGES.SHUTDOWN_STARTED);

    const forceExitTimer = setTimeout(() => {
      deps.logger.fatal({ timeoutMs: deps.timeoutMs }, LOG_MESSAGES.SHUTDOWN_TIMEOUT);
      exit(EXIT_CODES.FAILURE);
    }, deps.timeoutMs);
    forceExitTimer.unref();

    try {
      await closeServer(deps.server);
      deps.logger.info(LOG_MESSAGES.HTTP_SERVER_CLOSED);
      await deps.pool.end();
      deps.logger.info(LOG_MESSAGES.DB_POOL_CLOSED);
      deps.logger.info(LOG_MESSAGES.SHUTDOWN_COMPLETE);
      exit(exitCode);
    } catch (error) {
      deps.logger.error({ err: error }, LOG_MESSAGES.SHUTDOWN_FAILED);
      exit(EXIT_CODES.FAILURE);
    } finally {
      clearTimeout(forceExitTimer);
    }
  };

  return (options) => {
    inFlight ??= run(options);
    return inFlight;
  };
}

/** Minimal process surface used to register handlers (injectable for tests). */
export type ProcessEvent = ShutdownSignal | 'unhandledRejection' | 'uncaughtException';
/** Whatever a process event may carry (signal name, rejection reason, error). */
export type ProcessEventPayload = Error | object | string | number | boolean | null | undefined;
export interface ProcessLike {
  on(event: ProcessEvent, listener: (payload: ProcessEventPayload) => void): void;
}

/**
 * Wire OS signals and fatal process events to the shutdown routine.
 * Fatal events are logged at `fatal` level and shut down with a failure code.
 */
export function registerProcessHandlers(
  shutdown: Shutdown,
  logger: AppLogger,
  proc: ProcessLike = process,
): void {
  for (const signal of SHUTDOWN_SIGNALS) {
    proc.on(signal, () => {
      void shutdown({ reason: signal });
    });
  }

  proc.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, LOG_MESSAGES.UNHANDLED_REJECTION);
    void shutdown({ reason: LOG_MESSAGES.UNHANDLED_REJECTION, exitCode: EXIT_CODES.FAILURE });
  });

  proc.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, LOG_MESSAGES.UNCAUGHT_EXCEPTION);
    void shutdown({ reason: LOG_MESSAGES.UNCAUGHT_EXCEPTION, exitCode: EXIT_CODES.FAILURE });
  });
}
