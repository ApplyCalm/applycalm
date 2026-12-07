// The one Codex sign-in at a time, as in T3 Code. Settings starts and cancels it, and Remove ends
// every sign-in to the account it removes before it deletes that account's home.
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
  /**
   * Ends every sign-in to `account`, and waits until each has ended, a cancelled one still ending
   * included. Then runs `remove`, and refuses a sign-in to `account` until every Remove of it has
   * ended.
   */
  readonly removing: <T>(account: string, remove: () => Promise<T>) => Promise<T>;
  /** Ends every sign-in, waits until each has ended, and refuses any after, as the app quits. */
  readonly quit: () => Promise<void>;
}

export function codexSignIns(): CodexSignIns {
  let running: Running | undefined;
  // A cancelled sign-in may still hold its home after a newer one has started.
  const unfinished = new Set<Running>();
  // How many Removes of each account are running. A sign-in is refused until the last has ended.
  const removals = new Map<string, number>();
  let quitting = false;
  return {
    run: async (account, signIn) => {
      if (quitting) throw new Error("ApplyCalm is quitting.");
      if (account !== null && removals.has(account))
        throw new Error(`Codex account ${account} is being removed.`);
      running?.controller.abort();
      const controller = new AbortController();
      const finished = signIn(controller.signal);
      const mine = { account, controller, finished };
      running = mine;
      unfinished.add(mine);
      try {
        return await finished;
      } finally {
        unfinished.delete(mine);
        if (running === mine) running = undefined;
      }
    },
    cancel: () => running?.controller.abort(),
    removing: async (account, remove) => {
      removals.set(account, (removals.get(account) ?? 0) + 1);
      try {
        const ending = [...unfinished].filter((signIn) => signIn.account === account);
        for (const signIn of ending) signIn.controller.abort();
        // Each sign-in's own caller hears how it ended. Remove waits only until Codex let the home go.
        await Promise.allSettled(ending.map((signIn) => signIn.finished));
        return await remove();
      } finally {
        const left = (removals.get(account) ?? 1) - 1;
        if (left === 0) removals.delete(account);
        else removals.set(account, left);
      }
    },
    quit: async () => {
      quitting = true;
      for (const signIn of unfinished) signIn.controller.abort();
      // Each sign-in's own caller hears how it ended.
      await Promise.allSettled([...unfinished].map((signIn) => signIn.finished));
    },
  };
}
