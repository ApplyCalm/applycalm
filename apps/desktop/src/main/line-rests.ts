// Which applications of the waiting line rest, as the AI account that is to work on them is at its
// usage limit or has nobody signed in to it (T3_FEATURES §2). Each would only start a run that ends
// there. They go on by themselves after the reset or the next sign-in, since the person asked for
// each of them, and on no other agent.
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { Effect } from "effect";
import type { NamedAgent } from "../shared/job.ts";
import type { LineRest } from "../shared/waiting-line.ts";
import { LONGEST_WAIT_MS } from "./follow-up-watch.ts";
import { AFTER_RESET_MS } from "./limit-watch.ts";
import { harnessOf, namedAgent, type RunAgent } from "./run-agent.ts";
import { signInKey } from "./signed-in-since.ts";
import { isSignedOut, type KnownAccounts } from "./signed-out.ts";
import { reachedUntil, reachedUntimed, spending, spends, type StandIns } from "./stand-in.ts";

// How long after a look that failed the line is looked at once more.
const AGAIN_MS = 60_000;
// How long an account rests whose agent told no reset. It can be a short refusal or a used-up plan,
// so the first one in the line tries it once an hour, and a try that fails costs one entry.
const TRY_AFTER_MS = 3_600_000;
// How far back a limit with no reset counts until a run after it did its work, as limit-ends.ts does.
const LONGEST_LIMIT_MS = 40 * 24 * 60 * 60_000;

export interface LineRestOptions extends StandIns {
  readonly providers: StandIns["providers"] & KnownAccounts["providers"];
  readonly failed: (error: unknown) => void;
  /** Runs `then` once after `ms`, and answers the way to call it off. */
  readonly later: (then: () => void, ms: number) => () => void;
}

/** Runs `then` once after `ms`, by the computer's own timer. */
export const byTimer: LineRestOptions["later"] = (then, ms) => {
  const timer = setTimeout(then, ms);
  return () => clearTimeout(timer);
};

/** What a look at the line finds of the accounts. */
export interface Resting {
  /** Those whose agent is at its limit or signed out now, each with the account it waits for. */
  readonly rests: ReadonlyMap<number, LineRest>;
  /**
   * For each account whose last limit told no reset, those that may try it, each with what it waits
   * for once another of them does.
   */
  readonly tries: readonly ReadonlyMap<number, LineRest>[];
}

export interface LineRests {
  /** What `applications` wait for beside those `atWork`, one of which can try an account already. */
  readonly of: (applications: readonly number[], atWork: readonly number[]) => Promise<Resting>;
  /** Calls `look` once the first of `rests` is over, in place of what was to be called before. */
  readonly wake: (rests: Iterable<LineRest>, look: () => Promise<void>) => void;
}

/** What others wait for while one tries the account of `agent`, whose last limit told no reset. */
async function triedOf(services: StandIns, agent: RunAgent): Promise<LineRest | undefined> {
  const met = await reachedUntimed(services, agent, LONGEST_LIMIT_MS);
  if (met === undefined) return undefined;
  const at = new Date(Date.parse(met) + TRY_AFTER_MS).toISOString();
  return { agent: namedAgent(agent), at, told: false, trying: true };
}

interface Account {
  /** Whether an agent is on it, also by another name of the same sign-in. */
  readonly has: (agent: NamedAgent) => boolean;
  readonly rest: LineRest | undefined;
  readonly tried?: LineRest | undefined;
  /** Those that may try it. */
  readonly tries: Map<number, LineRest>;
}

/** What the turn of `agent` would wait for, or nothing while its account has some of its limit left. */
async function restOf(services: StandIns, agent: RunAgent): Promise<LineRest | undefined> {
  const until = await reachedUntil(services, agent, AFTER_RESET_MS);
  if (until !== undefined) return { agent: namedAgent(agent), at: until, told: true };
  const met = await reachedUntimed(services, agent, TRY_AFTER_MS);
  if (met === undefined) return undefined;
  const at = new Date(Date.parse(met) + TRY_AFTER_MS).toISOString();
  return { agent: namedAgent(agent), at, told: false };
}

/** Runs `look` when the first of some rests is over, and again after a while when it failed. */
function waker({ failed, later }: Pick<LineRestOptions, "failed" | "later">): LineRests["wake"] {
  let callOff: (() => void) | undefined;
  let newest: symbol | undefined;
  return (rests, look) => {
    callOff?.();
    callOff = undefined;
    const mine = Symbol("wait");
    newest = mine;
    // The end of a try asks for the next by itself, and so does a sign-in.
    const ends = [...rests].flatMap((rest) =>
      "signedOut" in rest || rest.trying ? [] : [Date.parse(rest.at)],
    );
    if (ends.length === 0) return;
    let told = false;
    const run = async () => {
      try {
        await look();
      } catch (error) {
        // Told once, as the workspace may be busy only for a while.
        if (!told) failed(error);
        told = true;
        // A newer wait came while this one looked.
        if (newest === mine) after(AGAIN_MS);
      }
    };
    const after = (ms: number) => {
      callOff = later(() => void run(), Math.min(ms, LONGEST_WAIT_MS));
    };
    after(Math.max(0, Math.min(...ends) + AFTER_RESET_MS - Date.now()));
  };
}

export function lineRests(options: LineRestOptions): LineRests {
  const { workspace, agentOf, settings, signedInSince } = options;
  const services: StandIns = {
    ...options,
    // Signed out, nothing can start on the account yet, so its limit still says how long to wait. A
    // later sign-in outside the app ends that, where the tool tells of one.
    signedInSince: async (agent, at) => {
      const { signedIn, signedOut } = settings();
      const key = signInKey(harnessOf(agent), agent.account);
      const out = signedOut?.includes(key) ? signedIn?.[key] : undefined;
      const since = out !== undefined && out > at ? out : at;
      return (await signedInSince?.(agent, since)) === true;
    },
  };
  /** The agent of each of `applications`, but those whose account was removed. */
  const agentsOf = async (applications: readonly number[]) => {
    const picks = await workspace(
      Effect.forEach(applications, (application) =>
        Effect.map(agentChoiceOf(application), (picked) => ({ application, picked })),
      ),
    );
    return picks.flatMap(({ application, picked }) => {
      const agent = agentOf(picked);
      return agent.removed ? [] : [{ application, agent, named: namedAgent(agent) }];
    });
  };
  /** The account of `agent`, which one of those `working` may try already. */
  const accountOf = async (agent: RunAgent, working: readonly NamedAgent[]): Promise<Account> => {
    const accounts = await spending(services, agent);
    const has = spends(accounts, agent);
    // A reset starts nothing while nobody is signed in, so this comes before a limit.
    if (await isSignedOut(options, agent, accounts)) {
      const trying = working.some(has) ? { trying: true as const } : {};
      const rest = { agent: namedAgent(agent), signedOut: true as const, ...trying };
      return { has, rest, tries: new Map() };
    }
    const rest = await restOf(services, agent);
    const tried = rest === undefined ? await triedOf(services, agent) : undefined;
    const known = working.some(has) ? { rest: rest ?? tried } : { rest, tried };
    return { ...known, has, tries: new Map() };
  };
  return {
    of: async (applications, atWork) => {
      const rests = new Map<number, LineRest>();
      const working = (await agentsOf(atWork)).map(({ named }) => named);
      // A long line is mostly on one account, whose limit is read once.
      const accounts: Account[] = [];
      for (const { application, agent, named } of await agentsOf(applications)) {
        let account = accounts.find((one) => one.has(named));
        if (account === undefined) {
          account = await accountOf(agent, working);
          accounts.push(account);
        }
        const { rest, tried, tries } = account;
        if (rest !== undefined) rests.set(application, { ...rest, agent: named });
        if (tried !== undefined) tries.set(application, { ...tried, agent: named });
      }
      return { rests, tries: accounts.map(({ tries }) => tries) };
    },
    wake: waker(options),
  };
}
