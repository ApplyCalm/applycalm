// The files the app writes for an application with no turn or press of the person's to wait for: a
// download that came, and the picture of a form just handed over. A delete stops or waits for each,
// and one that comes later writes nothing, so no file of a deleted application comes back.

export interface FileWriters {
  /** Runs `write` for `application` and answers as it does, or runs nothing once it is deleted. */
  readonly write: <T>(application: number, write: () => Promise<T>) => Promise<T | undefined>;
  /** Keeps `stop`, which a delete of `application` calls, until the call this gives back. */
  readonly coming: (application: number, stop: () => void) => () => void;
  /** Whether the person deleted `application`, or its delete is on its way. */
  readonly refuses: (application: number) => boolean;
  /**
   * Runs `erase` once nothing writes for `application` any more. An `erase` that fails lets it have
   * files again.
   */
  readonly erase: (application: number, erase: () => Promise<void>) => Promise<void>;
}

/** The keys of `held` that are of `application`. */
const ofOne = <Key>(held: ReadonlyMap<Key, number>, application: number): Key[] =>
  [...held].flatMap(([key, id]) => (id === application ? [key] : []));

export function createFileWriters(): FileWriters {
  const refused = new Set<number>();
  const writing = new Map<Promise<unknown>, number>();
  const stops = new Map<() => void, number>();
  return {
    write: async (application, write) => {
      if (refused.has(application)) return undefined;
      const work = write();
      writing.set(work, application);
      try {
        return await work;
      } finally {
        writing.delete(work);
      }
    },
    coming: (application, stop) => {
      // A call of its own, so two files with the same `stop` are kept apart.
      const call = () => stop();
      stops.set(call, application);
      return () => {
        stops.delete(call);
      };
    },
    refuses: (application) => refused.has(application),
    erase: async (application, erase) => {
      refused.add(application);
      for (const stop of ofOne(stops, application)) stop();
      // Each reports its own failure to who started it.
      await Promise.allSettled(ofOne(writing, application));
      try {
        await erase();
      } catch (error) {
        refused.delete(application);
        throw error;
      }
    },
  };
}

/** The one the app's downloads, fills and deletes share. */
export const fileWriters: FileWriters = createFileWriters();
