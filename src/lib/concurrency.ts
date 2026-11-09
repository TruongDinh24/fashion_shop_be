/**
 * Runs `task` over `items` with at most `limit` tasks in flight and never throws: every task
 * that ran is reported as a settled result, in item order. After the first rejection no new
 * task is started (tasks already running finish), so the result can be shorter than `items`.
 */
export async function settleWithConcurrency<Item, Result>(
  items: readonly Item[],
  limit: number,
  task: (item: Item, index: number) => Promise<Result>,
): Promise<readonly PromiseSettledResult<Result>[]> {
  const settled = new Map<number, PromiseSettledResult<Result>>();
  const queue = items.entries();
  let failed = false;

  const worker = async (): Promise<void> => {
    for (const [index, item] of queue) {
      if (failed) {
        return;
      }
      const [outcome] = await Promise.allSettled([task(item, index)]);
      settled.set(index, outcome);
      if (outcome.status === 'rejected') {
        failed = true;
      }
    }
  };

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));

  return [...settled.entries()].sort(([a], [b]) => a - b).map(([, outcome]) => outcome);
}
