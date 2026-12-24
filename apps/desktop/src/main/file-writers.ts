// The files the app writes for an application with no turn or press of the person's to wait for: a
// download that came, and the picture of a form just handed over. A delete stops or waits for each,
// and one that comes later writes nothing, so no file of a deleted application comes back.

export interface FileWriters {
  /** Runs `write` for `application` and answers as it does, or runs nothing once it is deleted. */
  readonly write: <T>(application: number, write: () => Promise<T>) => Promise<T | undefined>;
  /**
   * Runs `write` as `write` does, once a delete of `application` on its way is over, so one that
   * fails loses nothing that came meanwhile. The delete itself never waits for it.
   */
  readonly writeOnceSure: <T>(
    application: number,
    write: () => Promise<T>,
  ) => Promise<T | undefined>;
  /** Keeps `stop`, which a delete of `application` calls, until the call this gives back. */
  readonly coming: (application: number, stop: () => void) => () => void;
  /** Whether the person deleted `application`, or its delete is on its way. */
  readonly refuses: (application: number) => boolean;
  /**
   * Runs `erase` once nothing writes for `application` any more. An `erase` that fails lets it have
   * files again.
   */
  readonly erase: (application: number, erase: () => Promise<unknown>) => Promise<void>;
}

/** The keys of `held` that are of `application`. */
const ofOne = <Key>(held: ReadonlyMap<Key, number>, application: number): Key[] =>
  [...held].flatMap(([key, id]) => (id === application ? [key] : []));

export function createFileWriters(): FileWriters {
  const refused = new Set<number>();
  const writing = new Map<Promise<unknown>, number>();
  const stops = new Map<() => void, number>();
  const erasing = new Map<number, Promise<void>>();
  const write: FileWriters["write"] = async (application, start) => {
    if (refused.has(application)) return undefined;
    const work = start();
    writing.set(work, application);
    try {
      return await work;
    } finally {
      writing.delete(work);
    }
  };
  const writeOnceSure: FileWriters["writeOnceSure"] = async (application, start) => {
    const going = erasing.get(application);
    if (going === undefined) return write(application, start);
    await going;
    // Another delete may have begun by now.
    return writeOnceSure(application, start);
  };
  return {
    write,
    writeOnceSure,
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
      const { promise: over, resolve } = Promise.withResolvers<void>();
      refused.add(application);
      erasing.set(application, over);
      try {
        for (const stop of ofOne(stops, application)) stop();
        // Each reports its own failure to who started it.
        await Promise.allSettled(ofOne(writing, application));
        await erase();
      } catch (error) {
        refused.delete(application);
        throw error;
      } finally {
        erasing.delete(application);
        resolve();
      }
    },
  };
}

/** The one the app's downloads, fills and deletes share. */
export const fileWriters: FileWriters = createFileWriters();
