// The one Codex sign-in at a time, as in T3 Code. Settings starts and cancels it, copies its link
// or opens it again, and Remove ends every sign-in to the account it removes before it deletes that
// account's home.
import type { CodexAccountRef } from "../shared/settings.ts";
import { codexSessions, type CodexSessions } from "./codex-sessions.ts";
import { oneAtATime, type OneAtATime } from "./one-at-a-time.ts";

interface Running {
  readonly account: CodexAccountRef;
  readonly controller: AbortController;
  readonly finished: Promise<unknown>;
  /** The link to the sign-in page, once Codex gave it. */
  readonly link: () => string | undefined;
}

export interface CodexSignIns {
  readonly sessions: CodexSessions;
  readonly inspecting: OneAtATime;
  /**
   * Runs a sign-in to `account`, or to the person's own Codex when null, ending the one before.
   * The sign-in `offer`s the link to its page once Codex gives it.
   */
  readonly run: <T>(
    account: CodexAccountRef,
    signIn: (signal: AbortSignal, offer: (link: string | undefined) => void) => Promise<T>,
  ) => Promise<T>;
  readonly signOut: <T>(logout: (signal: AbortSignal) => Promise<T>) => Promise<T>;
  /** Whether a sign-in or a sign-out runs, one cancelled that has not ended included. */
  readonly underWay: () => boolean;
  /** The link of the sign-in running now, for Settings to copy or open again. None once cancelled. */
  readonly link: () => string | undefined;
  /** Window close interrupts both operations. Cancel only ends sign-in. */
  readonly close: () => void;
  readonly cancel: () => void;
  /**
   * Ends every sign-in to `account`, and waits until each has ended, a cancelled one still ending
   * included. Then runs `remove`, and refuses a sign-in to `account` until every Remove of it has
   * ended.
   */
  readonly removing: <T>(account: string, remove: () => Promise<T>) => Promise<T>;
  /**
   * Ends every sign-in, waits until each has ended and every Remove has ended, and refuses either
   * after, as the app quits.
   */
  readonly quit: () => Promise<void>;
}

async function removeAfterLogin<T>(
  unfinished: Set<Running>,
  removals: Map<string, number>,
  account: string,
  remove: () => Promise<T>,
): Promise<T> {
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
}

/** Keeps `work` in `running` until it has ended, so a quit can wait for it. */
async function tracked<T>(running: Set<Promise<unknown>>, work: Promise<T>): Promise<T> {
  running.add(work);
  try {
    return await work;
  } finally {
    running.delete(work);
  }
}

async function stopSignIns(
  unfinished: Set<Running>,
  inspecting: OneAtATime,
  deleting: Set<Promise<unknown>>,
) {
  for (const signIn of unfinished) signIn.controller.abort();
  // Each sign-in's and each Remove's own caller hears how it ended.
  await Promise.allSettled([...unfinished].map((signIn) => signIn.finished));
  // Settings can start an account check without starting a sign-in.
  await inspecting.idle();
  await Promise.allSettled(deleting);
}

function available(signingOut: boolean) {
  if (signingOut) throw new Error("Codex is signing out.");
}

export function codexSignIns(): CodexSignIns {
  const inspecting = oneAtATime();
  let running: Running | undefined;
  // A cancelled sign-in may still hold its home after a newer one has started.
  const unfinished = new Set<Running>();
  // How many Removes of each account are running. A sign-in is refused until the last has ended.
  const removals = new Map<string, number>();
  // A Remove cut short by the app's exit leaves the account listed with part of its home.
  const deleting = new Set<Promise<unknown>>();
  let quitting = false;
  let signingOut = false;
  const run: CodexSignIns["run"] = async (account, signIn) => {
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
  };
  return {
    sessions: codexSessions(),
    inspecting,
    run: async (account, signIn) => {
      available(signingOut);
      return run(account, signIn);
    },
    signOut: async (logout) => {
      // Different names can share a home, including the default home.
      if (signingOut || unfinished.size || removals.size) throw new Error("Codex is busy.");
      signingOut = true;
      try {
        return await run(null, logout);
      } finally {
        signingOut = false;
      }
    },
    underWay: () => unfinished.size > 0,
    link: () => (running?.controller.signal.aborted === false ? running.link() : undefined),
    close: () => running?.controller.abort(),
    cancel: () => (signingOut ? undefined : running?.controller.abort()),
    removing: async (account, remove) => {
      available(signingOut);
      if (quitting) throw new Error("ApplyCalm is quitting.");
      return tracked(deleting, removeAfterLogin(unfinished, removals, account, remove));
    },
    quit: () => {
      quitting = true;
      return stopSignIns(unfinished, inspecting, deleting);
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
