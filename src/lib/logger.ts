import { pino, type Logger, type LoggerOptions } from 'pino';
import type { AppConfig } from '../config/env.js';
import { LOG_REDACT_CENSOR, LOG_REDACT_PATHS, PINO_PRETTY } from '../constants/app.constants.js';

export type AppLogger = Logger;

function baseOptions(config: AppConfig): LoggerOptions {
  return {
    level: config.log.level,
    base: { env: config.env },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [...LOG_REDACT_PATHS],
      censor: LOG_REDACT_CENSOR,
    },
  };
}

/**
 * Create the application logger.
 * Pretty printing is enabled only in development; every other environment
 * emits newline-delimited JSON suitable for log shippers.
 */
export function createLogger(config: AppConfig): AppLogger {
  const options = baseOptions(config);
  if (!config.isDevelopment) {
    return pino(options);
  }
  return pino({
    ...options,
    transport: {
      target: PINO_PRETTY.TARGET,
      options: {
        colorize: true,
        translateTime: PINO_PRETTY.TRANSLATE_TIME,
        ignore: PINO_PRETTY.IGNORE,
      },
    },
  });
}

/** Minimal JSON logger used before configuration has been validated. */
export function createBootstrapLogger(): AppLogger {
  return pino({ timestamp: pino.stdTimeFunctions.isoTime });
}
