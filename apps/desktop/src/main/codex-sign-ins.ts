// The one Codex sign-in at a time, as in T3 Code. Settings starts and cancels it, copies its link
// or opens it again, and Remove ends every sign-in to the account it removes before it deletes that
// account's home.
import type { CodexAccountRef } from "../shared/settings.ts";

interface Running {
  readonly account: CodexAccountRef;
  readonly controller: AbortController;
  readonly finished: Promise<unknown>;
  /** The link to the sign-in page, once Codex gave it. */
  readonly link: () => string | undefined;
}

export interface CodexSignIns {
  /**
   * Runs a sign-in to `account`, or to the person's own Codex when null, ending the one before.
   * The sign-in `offer`s the link to its page once Codex gives it.
   */
  readonly run: <T>(
    account: CodexAccountRef,
    signIn: (signal: AbortSignal, offer: (link: string | undefined) => void) => Promise<T>,
  ) => Promise<T>;
  /** The link of the sign-in running now, for Settings to copy or open again. None once cancelled. */
  readonly link: () => string | undefined;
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
      let offered: string | undefined;
      const finished = signIn(controller.signal, (link) => {
        offered = link;
      });
      const mine = { account, controller, finished, link: () => offered };
      running = mine;
      unfinished.add(mine);
      try {
        return await finished;
      } finally {
        unfinished.delete(mine);
        if (running === mine) running = undefined;
      }
    },
    link: () => (running?.controller.signal.aborted === false ? running.link() : undefined),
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

/** What the page Codex gave a sign-in needs: the sign-in's signal and offer, the open, the word. */
export interface SignInPage {
  readonly signal: AbortSignal;
  readonly offer: (link: string) => void;
  readonly open: (link: string) => Promise<boolean>;
  /** Tells Settings whether the page opened. */
  readonly tell: (opened: boolean) => void;
}

/**
 * Offers the link Codex gave, opens its page and tells Settings whether it opened. A sign-in that
 * ended during the open tells nothing, as a newer sign-in to its row may run by then.
 */
export async function openSignInPage(link: string, page: SignInPage): Promise<void> {
  page.offer(link);
  const opened = await page.open(link);
  if (!page.signal.aborted) page.tell(opened);
}
