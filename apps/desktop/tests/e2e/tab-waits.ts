// Names what a run of tab-host.ts waits for, so a run that hangs says where it stood and not only
// that the test's own limit passed.

// The host's own limit for all its runs together, counted from its start. It ends just before the
// test's limit of 120 seconds (LIMIT in app.ts), so it cuts off no run that is only slow.
const HOST_MS = 110_000;

// What the run waits for now, each by a key of its own, as it can wait for two alike.
const open = new Map<symbol, string>();

/** Gives what `waiting` gives, which a run that hangs meanwhile names as `what`. */
export async function waitsFor<T>(what: string, waiting: Promise<T>): Promise<T> {
  const key = Symbol(what);
  open.set(key, what);
  try {
    return await waiting;
  } finally {
    open.delete(key);
  }
}

/** Gives what the run `name` gives, or fails at the host's limit with what it still waited for. */
export async function endsInTime<T>(name: string, run: () => Promise<T> | T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const waits = [...open.values()].join(", then ") || "nothing it names";
      const seconds = String(HOST_MS / 1000);
      reject(
        new Error(
          `The run ${name} had not ended ${seconds} s after the start. It waited: ${waits}.`,
        ),
      );
    }, HOST_MS - performance.now());
  });
  try {
    return await Promise.race([run(), late]);
  } finally {
    clearTimeout(timer);
  }
}
