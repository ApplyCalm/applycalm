// What each account of the person's AI told of its usage limits while it worked, for Settings to
// show. It comes from messages the tools send anyway and lasts until the app closes.
import type { HearsLimits, LimitWindow } from "@applycalm/harness-bridge/usage-limits";
import type { AccountLimits } from "../shared/limits.ts";
import { cliOf, type Settings } from "../shared/settings.ts";
import { setupsOf } from "../shared/setups.ts";
import { accountUse, runAccount } from "./codex-accounts.ts";
import type { PickedCodex } from "./import-harness.ts";
import type { JobRunOptions } from "./job-run.ts";
import type { YesPhones } from "./limit-stands.ts";
import { AFTER_RESET_MS } from "./limit-watch.ts";
import type { HarnessId } from "./run-agent.ts";

/**
 * Who told of a limit: the provider with the home of its Codex account, or the setup of any other,
 * undefined for the own of either.
 */
interface Teller {
  readonly provider: HarnessId;
  readonly home: string | undefined;
}

interface Told {
  readonly by: Teller;
  /** Each limit by its length, with the time it was told of last. */
  readonly windows: Map<number | null, AccountLimits["windows"][number]>;
  /**
   * When it said last that work goes on past a limit, as the person pays for more, and the limits
   * it had told of by then, which that holds for too. A limit used up after it ends this.
   */
  paid?: { readonly at: string; readonly past: Set<number | null> };
}

/** Keeps one limit, by the order they are told of in, as two can come in one moment. */
function keep(known: Told, window: LimitWindow, heardAt: string) {
  if (window.goesOn) known.paid = { at: heardAt, past: new Set(known.windows.keys()) };
  else if (window.usedPercent >= 100) delete known.paid;
  known.paid?.past.delete(window.minutes);
  known.windows.set(window.minutes, { ...window, heardAt });
}

/** What the limits of `provider`'s `account` are kept by. */
const tellerOf = (data: string, settings: Settings, provider: HarnessId, account: string | null) =>
  provider === "codex" ? accountUse(data, settings, account).home : (account ?? undefined);

export function heardLimits(now: () => number = Date.now) {
  let heard: Told[] = [];
  const of = ({ provider, home }: Teller) =>
    heard.find(({ by }) => by.provider === provider && by.home === home);
  // The few seconds after a reset count too, as the line waits for them (line-rests.ts).
  const stands = ({ resetsAt }: LimitWindow) =>
    resetsAt === undefined || new Date(resetsAt).getTime() + AFTER_RESET_MS > now();
  return {
    /** Keeps the limits `by` told of. A tool can tell of one at a time, so the others stay. */
    hears: (by: Teller, windows: readonly LimitWindow[]): void => {
      const known: Told = of(by) ?? { by, windows: new Map() };
      if (of(by) === undefined) heard.push(known);
      const heardAt = new Date(now()).toISOString();
      for (const window of windows) keep(known, window, heardAt);
    },
    /** Forgets what the accounts of `provider` told of, as `home` picks them by their home. */
    forgets: (provider: HarnessId, home: (of: string | undefined) => boolean): void => {
      heard = heard.filter(({ by }) => by.provider !== provider || !home(by.home));
    },
    /** What each account told of the limits that did not reset since, the shortest first. */
    listed: (data: string, settings: Settings): readonly AccountLimits[] => {
      return heard.flatMap(({ by: { provider, home }, windows, paid }) => {
        const standing = [...windows.values()]
          .filter(stands)
          .map((one) => (paid?.past.has(one.minutes) ? { ...one, goesOn: true as const } : one))
          .toSorted((one, other) => (one.minutes ?? Infinity) - (other.minutes ?? Infinity));
        if (standing.length === 0 && paid === undefined) return [];
        const paidAt = paid === undefined ? {} : { paidAt: paid.at };
        const accounts = [null, ...setupsOf(settings, provider).map(({ id }) => id)];
        const theirs = accounts.filter((id) => tellerOf(data, settings, provider, id) === home);
        return theirs.map((account) => ({ provider, account, windows: standing, ...paidAt }));
      });
    },
  };
}

/** The provider a run with this pick uses. */
export const providerOf = (picked: PickedCodex | undefined): HarnessId => {
  if (picked?.piModel) return "pi";
  return picked?.openCode ? "opencode" : (cliOf(picked?.cliModel) ?? "codex");
};

/** What Settings shows of the limits (limits-ipc.ts). */
export interface HeardLimits {
  readonly heard: () => readonly AccountLimits[];
  /** Calls `listener` each time a tool told of one, as it can with nothing else to tell. */
  readonly onHeard: (listener: () => void) => void;
  /** Forgets them for `accounts` of `provider`, which someone signed in to or out of. */
  readonly forgetsLimits: (provider: HarnessId, accounts: readonly (string | null)[]) => void;
  /** The phones whose yes waits for a reset, for the watch of the resets and for the runs. */
  readonly yesPhones: YesPhones;
}

interface Hearable extends Pick<JobRunOptions, "harness"> {
  readonly settings: () => Settings;
  /** `data` is the folder that holds the homes of the Codex accounts. */
  readonly providers: { readonly data: string };
}

/** `setup`, each of whose harnesses tells of the usage limits it hears, and what they told. */
export function hearing<T extends Hearable>(setup: T, now?: () => number): T & HeardLimits {
  const { settings, providers } = setup;
  const heard = heardLimits(now);
  const listeners: (() => void)[] = [];
  const harness: JobRunOptions["harness"] = (confirmed, ownSetup, picked, of) => {
    const made = setup.harness(confirmed, ownSetup, picked, of);
    const provider = providerOf(picked);
    const own = provider === "codex" ? picked?.home : picked?.account;
    const home = picked === undefined ? runAccount(providers.data, settings()).home : own;
    const by = { provider, home };
    const limits: HearsLimits = (windows) => {
      heard.hears(by, windows);
      for (const listener of listeners) listener();
    };
    return {
      runTurn: (turn) => made.runTurn({ ...turn, limits }),
      runSearch: (turn) => made.runSearch({ ...turn, limits }),
    };
  };
  return {
    ...setup,
    harness,
    heard: () => heard.listed(providers.data, settings()),
    onHeard: (listener) => void listeners.push(listener),
    yesPhones: new Map(),
    forgetsLimits: (provider, accounts) =>
      heard.forgets(provider, (home) =>
        accounts.some((id) => tellerOf(providers.data, settings(), provider, id) === home),
      ),
  };
}
