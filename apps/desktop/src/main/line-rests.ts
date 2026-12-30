// Which applications of the waiting line rest, as the AI account that is to work on them is at its
// usage limit (T3_FEATURES §2). Each would only start a run that ends at the limit. They go on by
// themselves after the reset, since the person asked for each of them, and on no other agent.
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { Effect } from "effect";
import type { NamedAgent } from "../shared/job.ts";
import { sameLimit } from "../shared/limits.ts";
import type { LineRest } from "../shared/waiting-line.ts";
import { LONGEST_WAIT_MS } from "./follow-up-watch.ts";
import { AFTER_RESET_MS } from "./limit-watch.ts";
import { harnessOf, namedAgent, type RunAgent } from "./run-agent.ts";
import { signInKey } from "./signed-in-since.ts";
import { reachedUntil, reachedUntimed, type StandIns } from "./stand-in.ts";

// How long after a look that failed the line is looked at once more.
const AGAIN_MS = 60_000;
// How long an account rests whose agent told no reset. It can be a short refusal or a used-up plan,
// so the first one in the line tries it once an hour, and a try that fails costs one entry.
const TRY_AFTER_MS = 3_600_000;

export interface LineRestOptions extends StandIns {
  readonly failed: (error: unknown) => void;
  /** Runs `then` once after `ms`, and answers the way to call it off. */
  readonly later: (then: () => void, ms: number) => () => void;
}

/** Runs `then` once after `ms`, by the computer's own timer. */
export const byTimer: LineRestOptions["later"] = (then, ms) => {
  const timer = setTimeout(then, ms);
  return () => clearTimeout(timer);
};

export interface LineRests {
  /** Those of `applications` whose agent is at its limit now, each with the account it waits for. */
  readonly of: (applications: readonly number[]) => Promise<ReadonlyMap<number, LineRest>>;
  /** Calls `look` once the first of `rests` is over, in place of what was to be called before. */
  readonly wake: (rests: Iterable<LineRest>, look: () => Promise<void>) => void;
}

/** What the turn of `agent` would wait for, or nothing while its account has some of its limit left. */
async function restOf(services: StandIns, agent: RunAgent) {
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
    const ends = [...rests].map(({ at }) => Date.parse(at));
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
  return {
    of: async (applications) => {
      const picks = await workspace(
        Effect.forEach(applications, (application) =>
          Effect.map(agentChoiceOf(application), (picked) => ({ application, picked })),
        ),
      );
      const rests = new Map<number, LineRest>();
      // A long line is mostly on one account, whose limit is read once.
      const accounts: { readonly agent: NamedAgent; readonly rest: LineRest | undefined }[] = [];
      for (const { application, picked } of picks) {
        const agent = agentOf(picked);
        if (agent.removed) continue;
        const named = namedAgent(agent);
        let account = accounts.find((one) => sameLimit(one.agent, named));
        if (account === undefined) {
          account = { agent: named, rest: await restOf(services, agent) };
          accounts.push(account);
        }
        if (account.rest !== undefined) rests.set(application, account.rest);
      }
      return rests;
    },
    wake: waker(options),
  };
}
