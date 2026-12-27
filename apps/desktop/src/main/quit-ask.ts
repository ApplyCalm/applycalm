// The question before a quit that would lose work ApplyCalm keeps in memory alone, which is a CV
// import (ARCHITECTURE §7, step 1). A signal of the system asks nothing.

export interface LosingWork {
  /** Whether a quit now would lose the work. */
  readonly needed: () => boolean;
  /** A save under way, if any. Its end says whether there is still something to lose. */
  readonly settled: () => Promise<void> | undefined;
  /** Asks the person, and gives whether they quit all the same. */
  readonly agreed: () => Promise<boolean>;
  /** Hears that the question could not be asked. */
  readonly failed: (error: unknown) => void;
}

/** The close of a window, as Electron tells it. */
interface Closing {
  readonly defaultPrevented: boolean;
  readonly preventDefault: () => void;
}

export interface QuitAsk {
  /** The person quits: leaves at once, or once they agreed to lose the work. */
  readonly quit: () => void;
  /** The system ends the app, whatever the box says. */
  readonly signalled: () => void;
  /** Whether the quit waits for a save or for the person's answer. */
  readonly open: () => boolean;
  /** Names the work, once the app that serves it has started. */
  readonly about: (work: LosingWork) => void;
  /** A close that would end the app asks first, while the window is still there. */
  readonly closing: (event: Closing) => void;
}

export function quitAsk(leave: () => void): QuitAsk {
  let work: LosingWork | undefined;
  let state: "running" | "asking" | "gone" = "running";
  const now = () => state;
  const go = () => {
    if (state === "gone") return;
    state = "gone";
    leave();
  };
  const ask = async ({ needed, settled, agreed }: LosingWork) => {
    state = "asking";
    // A box that could not open gave no yes, so the app stays.
    let leaves = false;
    try {
      const saving = settled();
      if (saving) await saving;
      if (now() === "asking") leaves = !needed() || (await agreed());
    } finally {
      if (now() === "asking") {
        if (leaves) go();
        else state = "running";
      }
    }
  };
  const quit = () => {
    if (state !== "running") return;
    if (work?.needed()) ask(work).catch(work.failed);
    else go();
  };
  return {
    quit,
    signalled: go,
    open: () => state === "asking",
    about: (losing) => {
      work = losing;
    },
    closing: (event) => {
      if (event.defaultPrevented || state === "gone" || !work?.needed()) return;
      event.preventDefault();
      quit();
    },
  };
}
