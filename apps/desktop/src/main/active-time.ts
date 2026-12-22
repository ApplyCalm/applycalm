// Counts how long the person is active in the application the Workspace shows (ROADMAP, Phase 1
// exit test). It sees only that an input came and when, never which key or where, and keeps one
// length of time for each application.
// A longer pause between two inputs is time away, and none of it counts.
const PAUSE_MS = 60_000;
// So a crash loses little, and the file is not written at each move of the pointer.
const KEEP_EVERY_MS = 30_000;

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
}

/** Counts the time between two inputs in one application, when they are a minute apart or less. */
export function activeTime({ now, keep }: ActiveOptions): ActiveTime {
  let open: { readonly application: number; at: number; ms: number } | undefined;
  const leaves = async () => {
    const left = open;
    open = undefined;
    if (left !== undefined && left.ms > 0) await keep(left.application, left.ms);
  };
  return {
    leaves,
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
      const { ms } = open;
      open.ms = 0;
      await keep(application, ms);
    },
  };
}
