/** A page's reads of one thing, of which it keeps the latest only. */
export interface LatestReads<A> {
  readonly read: (read: () => Promise<A>) => Promise<void>;
  /** Keeps nothing more, as when the page leaves or reads something else. */
  readonly stop: () => void;
}

/**
 * Hands `keep` the answer of the latest read only. Reads answer through separate IPC calls, so a
 * read that started earlier can end later, and its older answer is dropped.
 */
export function latestReads<A>(keep: (value: A) => void): LatestReads<A> {
  let started = 0;
  let stopped = false;
  return {
    read: async (read) => {
      started += 1;
      const mine = started;
      const value = await read();
      if (!stopped && mine === started) keep(value);
    },
    stop: () => {
      stopped = true;
    },
  };
}
