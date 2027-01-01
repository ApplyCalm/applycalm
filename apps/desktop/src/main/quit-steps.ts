// The steps of a quit that has begun, apart from Electron, which quit.ts gives them.
import { cleanup } from "./turn-ends.ts";
import { allOver, pageWork } from "./under-way.ts";

export interface QuitWork {
  /** Ends the app's own work. */
  readonly finish: () => Promise<void>;
  /** Saves the sites' cookies and page storage. */
  readonly save: () => Promise<void>;
  /** Lets the app go, once all is kept. */
  readonly leave: () => void;
  /** Ends the app with what is kept by then. */
  readonly exit: () => void;
  /** How long the stops and the save may take before a further Quit ends the app. */
  readonly stallMs: number;
}

export function quitSteps({ finish, save, leave, exit, stallMs }: QuitWork) {
  let phase: "stopping" | "lastSave" | "gone" = "stopping";
  const since = performance.now();
  const goes = (how: () => void) => {
    if (phase === "gone") return;
    phase = "gone";
    how();
  };
  return {
    /** Takes each step, also when one before it failed, lets the app go and tells every failure. */
    run: async (): Promise<void> => {
      try {
        // The save comes after the stops, as a site can still answer while the turns stop. The
        // window takes input during it, so what the page asks to keep then is waited for too.
        await cleanup([finish, save, () => allOver(pageWork)]);
      } finally {
        goes(leave);
      }
    },
    /**
     * A further Quit. Once the quit has stalled it saves the sites a last time and ends the app, and
     * one more press ends it at once. It does nothing to an app that was let go, as into an update.
     */
    again: (): void => {
      if (phase === "lastSave") goes(exit);
      if (phase !== "stopping" || performance.now() - since < stallMs) return;
      phase = "lastSave";
      void save().finally(() => goes(exit));
    },
    isGone: (): boolean => phase === "gone",
  };
}
