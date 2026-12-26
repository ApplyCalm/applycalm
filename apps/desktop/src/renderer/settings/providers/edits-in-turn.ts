// Edits of one saved list that the person makes faster than each is saved, such as two removals.

/** Each edit waits for the one before, and changes the list that one left. */
export function editsInTurn<List>(saved: List) {
  let now = saved;
  let running = 0;
  let last: Promise<unknown> = Promise.resolve();
  const next = async <Kept>(step: () => Promise<Kept>): Promise<Kept> => {
    const before = last;
    const { promise, resolve } = Promise.withResolvers<void>();
    last = promise;
    running += 1;
    await before;
    try {
      return await step();
    } finally {
      running -= 1;
      resolve();
    }
  };
  return {
    /** The list as the settings hold it, which an edit on its way is ahead of. */
    read: (list: List) => {
      if (running === 0) now = list;
    },
    /** Saves what `change` makes of the list, and answers whether it was kept. */
    make: (change: (list: List) => List, save: (list: List) => Promise<boolean>) =>
      next(async () => {
        const changed = change(now);
        const kept = await save(changed);
        if (kept) now = changed;
        return kept;
      }),
  };
}
