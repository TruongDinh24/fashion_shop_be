import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CODES } from '../../../src/constants/app.constants.js';
import { createLogger } from '../../../src/lib/logger.js';
import {
  createShutdown,
  registerProcessHandlers,
  type ClosableServer,
  type Shutdown,
} from '../../../src/lib/shutdown.js';
import { buildTestConfig } from '../../helpers/test-app.js';

const TIMEOUT_MS = 1_000;

type CloseCallback = (error?: Error) => void;

function fakeServer(closeError?: Error): ClosableServer & { closeSpy: ReturnType<typeof vi.fn> } {
  const closeSpy = vi.fn((callback: CloseCallback) => {
    callback(closeError);
  });
  return { closeSpy, close: closeSpy };
}

function setup(options: { closeError?: Error; poolEnd?: () => Promise<void> } = {}) {
  const logger = createLogger(buildTestConfig());
  const server = fakeServer(options.closeError);
  const endSpy = vi.fn(options.poolEnd ?? (() => Promise.resolve()));
  const exit = vi.fn();
  const shutdown = createShutdown({
    server,
    pool: { end: endSpy },
    logger,
    timeoutMs: TIMEOUT_MS,
    exit,
  });
  return { shutdown, server, endSpy, exit, logger };
}

describe('createShutdown', () => {
  it('closes the server, drains the pool, then exits with success', async () => {
    const { shutdown, server, endSpy, exit } = setup();

    await shutdown({ reason: 'SIGTERM' });

    expect(server.closeSpy).toHaveBeenCalledOnce();
    expect(endSpy).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(EXIT_CODES.SUCCESS);
  });

  it('uses the provided exit code', async () => {
    const { shutdown, exit } = setup();

    await shutdown({ reason: 'fatal', exitCode: EXIT_CODES.FAILURE });

    expect(exit).toHaveBeenCalledWith(EXIT_CODES.FAILURE);
  });

  it('is idempotent: concurrent calls share one shutdown', async () => {
    const { shutdown, server, endSpy } = setup();

    await Promise.all([shutdown({ reason: 'SIGINT' }), shutdown({ reason: 'SIGTERM' })]);

    expect(server.closeSpy).toHaveBeenCalledOnce();
    expect(endSpy).toHaveBeenCalledOnce();
  });

  it('exits with failure when closing the server fails', async () => {
    const { shutdown, endSpy, exit } = setup({ closeError: new Error('close failed') });

    await shutdown({ reason: 'SIGTERM' });

    expect(endSpy).not.toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(EXIT_CODES.FAILURE);
  });

  describe('timeout', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('force-exits with failure when cleanup hangs', () => {
      const { shutdown, exit } = setup({ poolEnd: () => new Promise<void>(() => undefined) });

      void shutdown({ reason: 'SIGTERM' });
      vi.advanceTimersByTime(TIMEOUT_MS);

      expect(exit).toHaveBeenCalledWith(EXIT_CODES.FAILURE);
    });
  });

  it('uses process.exit by default', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const shutdown = createShutdown({
      server: fakeServer(),
      pool: { end: () => Promise.resolve() },
      logger: createLogger(buildTestConfig()),
      timeoutMs: TIMEOUT_MS,
    });

    await shutdown({ reason: 'test' });

    expect(exitSpy).toHaveBeenCalledWith(EXIT_CODES.SUCCESS);
  });
});

describe('registerProcessHandlers', () => {
  function register() {
    const emitter = new EventEmitter();
    const shutdownSpy = vi.fn(() => Promise.resolve());
    const shutdown: Shutdown = shutdownSpy;
    const logger = createLogger(buildTestConfig());
    const fatalSpy = vi.fn();
    vi.spyOn(logger, 'fatal').mockImplementation(fatalSpy);
    registerProcessHandlers(shutdown, logger, emitter);
    return { emitter, shutdownSpy, fatalSpy };
  }

  it.each([['SIGINT'], ['SIGTERM']])('shuts down gracefully on %s', (signal) => {
    const { emitter, shutdownSpy } = register();

    emitter.emit(signal, signal);

    expect(shutdownSpy).toHaveBeenCalledWith({ reason: signal });
  });

  it.each([['unhandledRejection'], ['uncaughtException']])(
    'logs fatal and shuts down with failure on %s',
    (event) => {
      const { emitter, shutdownSpy, fatalSpy } = register();

      emitter.emit(event, new Error('fatal'));

      expect(fatalSpy).toHaveBeenCalledOnce();
      expect(shutdownSpy).toHaveBeenCalledWith(
        expect.objectContaining({ exitCode: EXIT_CODES.FAILURE }),
      );
    },
  );
});
