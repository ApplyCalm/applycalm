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

/** The latest reads of several things, each by its key. */
export function readsByKey<A>(keep: (key: string, value: A) => void) {
  const readers = new Map<string, LatestReads<A>>();
  return (key: string): LatestReads<A> => {
    const reads = readers.get(key) ?? latestReads<A>((value) => keep(key, value));
    readers.set(key, reads);
    return reads;
  };
}

/** The person's moves on a page, of which only the latest, on the row still shown, goes on. */
export interface LatestMoves {
  /** Begins a move, and gives whether it still leads once it ends. */
  readonly begin: () => () => boolean;
  /** The page shows another row or left, so no move begun before leads. */
  readonly shown: () => void;
}

export function latestMoves(): LatestMoves {
  let latest = 0;
  return {
    begin: () => {
      latest += 1;
      const mine = latest;
      return () => mine === latest;
    },
    shown: () => {
      latest += 1;
    },
  };
}
