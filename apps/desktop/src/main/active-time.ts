// Counts how long the person is active in the application the Workspace shows (ROADMAP, Phase 1
// exit test). It sees only that an input came and when, never which key or where, and keeps one
// length of time for each application.
// A longer pause between two inputs is time away, and none of it counts.
const PAUSE_MS = 60_000;
// So a crash loses little, and the file is not written at each move of the pointer.
const KEEP_EVERY_MS = 30_000;

/** The application whose Workspace the app's page at `address` shows. */
export function applicationAt(address: string): number | undefined {
  // A window that has loaded nothing has no address.
  const id = /^#workspace\/(\d{1,9})$/.exec(URL.parse(address)?.hash ?? "")?.[1];
  return id === undefined ? undefined : Number(id);
}

export interface ActiveOptions {
  /** Milliseconds on a clock that no change of the computer's time moves. */
  readonly now: () => number;
  readonly keep: (application: number, ms: number) => Promise<void>;
}

export interface ActiveTime {
  /** An input of the person's came while the Workspace showed `application`, or no application. */
  readonly input: (application: number | undefined) => Promise<void>;
  /** The person left: what was counted is kept, and nothing counts until their next input. */
  readonly leaves: () => Promise<void>;
  /** Keeps what was counted so far, and gives when all of it is written. The count goes on. */
  readonly kept: () => Promise<void>;
}

/** Counts the time between two inputs in one application, when they are a minute apart or less. */
export function activeTime({ now, keep }: ActiveOptions): ActiveTime {
  let open: { readonly application: number; at: number; ms: number } | undefined;
  const writing = new Set<Promise<void>>();
  const write = async (one: { readonly application: number; ms: number }) => {
    const { application, ms } = one;
    one.ms = 0;
    if (ms === 0) return;
    const written = keep(application, ms);
    writing.add(written);
    try {
      await written;
    } finally {
      writing.delete(written);
    }
  };
  const leaves = async () => {
    const left = open;
    open = undefined;
    if (left !== undefined) await write(left);
  };
  return {
    leaves,
    kept: async () => {
      if (open !== undefined) await write(open);
      await Promise.all(writing);
    },
    input: async (application) => {
      const at = now();
      if (application === undefined || open?.application !== application) {
        const leaving = leaves();
        if (application !== undefined) open = { application, at, ms: 0 };
        return leaving;
      }
      const pause = at - open.at;
      open.at = at;
      if (pause <= PAUSE_MS) open.ms += pause;
      if (open.ms < KEEP_EVERY_MS) return;
      await write(open);
    },
  };
}
