// Keeps the computer from sleeping while the agent works, as T3 Code's KeepAwake.ts does, so an
// application left to run is done when the person comes back. The screen may still turn off.

/** T3 Code's grace: the next turn often starts right after the last, with no sleep in between. */
export const RELEASE_GRACE_MS = 60_000;

/** What holds the computer awake: Electron's power blocker, or a test's own. */
export interface Hold {
  readonly start: () => number;
  readonly stop: (id: number) => void;
}

export interface AwakeOptions {
  readonly hold: Hold;
  readonly wanted: () => boolean;
  readonly working: () => boolean;
  /** Runs `then` after the grace, and answers what cancels it. */
  readonly later: (then: () => void, ms: number) => () => void;
}

/** Answers what to call when a turn starts or ends, or the person changes the setting. */
export function keepAwake({ hold, wanted, working, later }: AwakeOptions): () => void {
  let held: number | undefined;
  let cancel: (() => void) | undefined;
  const release = () => {
    if (held !== undefined) hold.stop(held);
    held = undefined;
    cancel = undefined;
  };
  return () => {
    if (!wanted()) {
      cancel?.();
      release();
      return;
    }
    if (working()) {
      cancel?.();
      cancel = undefined;
      held ??= hold.start();
      return;
    }
    if (held !== undefined) cancel ??= later(release, RELEASE_GRACE_MS);
  };
}
