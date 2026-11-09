import { describe, expect, it } from 'vitest';
import { settleWithConcurrency } from '../../../src/lib/concurrency.js';

const ITEMS = [1, 2, 3, 4, 5, 6] as const;
const LIMIT = 2;

function tick(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

describe('settleWithConcurrency', () => {
  it('returns the results in item order', async () => {
    const results = await settleWithConcurrency(ITEMS, LIMIT, async (item) => {
      await tick();
      return item * 10;
    });

    expect(results).toEqual(ITEMS.map((item) => ({ status: 'fulfilled', value: item * 10 })));
  });

  it('never runs more tasks at once than the limit', async () => {
    let inFlight = 0;
    let peak = 0;

    await settleWithConcurrency(ITEMS, LIMIT, async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await tick();
      inFlight -= 1;
    });

    expect(peak).toBe(LIMIT);
  });

  it('stops starting new tasks after a failure and reports the ones that ran', async () => {
    const started: number[] = [];

    const results = await settleWithConcurrency(ITEMS, 1, async (item) => {
      started.push(item);
      await tick();
      if (item === 2) {
        throw new Error('boom');
      }
      return item;
    });

    expect(started).toEqual([1, 2]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
  });

  it('lets tasks that are already running finish after a failure', async () => {
    const results = await settleWithConcurrency([1, 2], 2, async (item) => {
      await tick();
      if (item === 1) {
        throw new Error('boom');
      }
      return item;
    });

    expect(results.map((result) => result.status)).toEqual(['rejected', 'fulfilled']);
  });

  it('handles an empty list', async () => {
    await expect(settleWithConcurrency([], LIMIT, () => Promise.resolve(1))).resolves.toEqual([]);
  });
});
