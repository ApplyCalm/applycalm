// The one Codex sign-in at a time, as in T3 Code. Settings starts and cancels it, and Remove ends it
// in the account it removes before it deletes that account's home.
import type { CodexAccountRef } from "../shared/settings.ts";

interface Running {
  readonly account: CodexAccountRef;
  readonly controller: AbortController;
  readonly finished: Promise<unknown>;
}

export interface CodexSignIns {
  /** Runs a sign-in to `account`, or to the person's own Codex when null, ending the one before. */
  readonly run: <T>(
    account: CodexAccountRef,
    signIn: (signal: AbortSignal) => Promise<T>,
  ) => Promise<T>;
  /** The person's Cancel, or the window closing. */
  readonly cancel: () => void;
  /** Ends the sign-in to `account`, if one runs, and waits until it has ended. */
  readonly endFor: (account: string) => Promise<void>;
}

export function codexSignIns(): CodexSignIns {
  let running: Running | undefined;
  return {
    run: async (account, signIn) => {
      running?.controller.abort();
      const controller = new AbortController();
      const finished = signIn(controller.signal);
      const mine = { account, controller, finished };
      running = mine;
      try {
        return await finished;
      } finally {
        if (running === mine) running = undefined;
      }
    },
    cancel: () => running?.controller.abort(),
    endFor: async (account) => {
      const current = running;
      if (current?.account !== account) return;
      current.controller.abort();
      // Its own caller hears how it ended. Remove waits only until Codex has let the home go.
      await Promise.allSettled([current.finished]);
    },
  };
}
