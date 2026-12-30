// Goes on with each application that waits for the reset of its usage limit (T3_FEATURES §2), by
// the person's yes. One timer waits for the next reset, as follow-up-watch.ts waits for a day.
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { sourceUrlOf } from "@applycalm/core/applications";
import { dueTurn } from "@applycalm/core/fit";
import { type LimitWait, limitWaitOf, limitWaits, waitForReset } from "@applycalm/core/limit-waits";
import { endYes, lapseYes, limitYeses } from "@applycalm/core/limit-yes";
import type { AgentUsed } from "@applycalm/core/run-events";
import { Clock, Effect } from "effect";
import { LONGEST_WAIT_MS } from "./follow-up-watch.ts";
import type { GoesOnAtReset } from "./job-resume.ts";
import type { JobRunOptions } from "./job-run.ts";
import { agentStands, atResetOf, lastAgent, phoneGone, type YesPhones } from "./limit-stands.ts";
import type { TabNow } from "./phone-retry.ts";
import type { RunAgent } from "./run-agent.ts";
import { storedJob } from "./stored-job.ts";
import type { Workspace } from "./workspace.ts";

// A vendor's clock and the computer's own differ by a few seconds.
export const AFTER_RESET_MS = 5000;
// How long after a failed look it runs once more. Each failure after it waits twice as long.
const AGAIN_MS = 5000;
const LONGEST_AGAIN_MS = 10 * 60 * 1000;
// As T3 Code does: a computer that slept longer than this goes on with nothing unseen.
const LATEST_MS = 24 * 60 * 60 * 1000;

export interface LimitWatchOptions extends Pick<JobRunOptions, "signedInSince"> {
  readonly workspace: Workspace;
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
  /** The phones whose yes waits, which the runs ask too as a turn starts. */
  readonly yesPhones: YesPhones;
  readonly tabNow: (application: number) => TabNow;
  readonly goOn: GoesOnAtReset;
  /** Tells the page that `application` changed. */
  readonly changed: (application: number) => void;
  readonly failed: (error: unknown) => void;
  /** Whether the app closes, whose next start says that the time has passed. */
  readonly gone: () => boolean;
  /** Runs `then` once after `ms`, and answers the way to call it off. */
  readonly later: (then: () => Promise<void>, ms: number) => () => void;
}

export interface LimitWatch {
  /**
   * Keeps the person's yes to go on with `application` at the reset of the limit `run` ended at,
   * the run their page showed, and answers if it waits. One by the yes of a phone stands only while
   * `still` says that the phone is allowed.
   */
  readonly wait: (application: number, run: number, still?: () => boolean) => Promise<boolean>;
  /** Ends each yes of a phone the person allows no more, whether it waits or is in the line. */
  readonly phonesChanged: () => Promise<void>;
  /** The person calls the wait off. The turn of `application` stays due. */
  readonly callOff: (application: number) => Promise<void>;
  /** Ends each wait whose time came while the app was closed, and waits for the others. */
  readonly start: () => Promise<void>;
  /** Looks again after a change, or after the computer woke. It does nothing before the start. */
  readonly look: () => Promise<void>;
  /** The person pressed in a page of `application`, which its fill then takes only on Hand back. */
  readonly used: (application: number) => Promise<void>;
  /** Ends each yes for an account that `ofAccount` picks, since someone signed in or out of it. */
  readonly signInChanged: (ofAccount: (used: AgentUsed) => boolean) => Promise<void>;
}

type Starts = Pick<LimitWait, "application" | "afterRun">;

/** The application `id` as stored, or nothing once it was deleted. */
const jobOf = (id: number) =>
  Effect.catchTag(storedJob(id), "ApplicationNotFound", () => Effect.succeed(undefined));

/** What each act asks of a wait, and how a yes ends by itself. */
function asksOf(options: LimitWatchOptions) {
  const { workspace, agentOf, tabNow, changed } = options;
  const now = () => workspace(Clock.currentTimeMillis);
  const resetOf = ({ application, afterRun }: Starts) =>
    atResetOf({ ...options, tab: () => tabNow(application) }, application, afterRun);
  /** Whether the turn of `one` could start on the agent it is due to run with. */
  const holds = async (one: Starts) => {
    const { picked } = await workspace(storedJob(one.application));
    return resetOf(one).holds(agentOf(picked));
  };
  const lapses = async ({ application, afterRun }: Starts) => {
    if (await workspace(lapseYes(application, afterRun))) changed(application);
  };
  return {
    now,
    resetOf,
    holds,
    lapses,
    /** Asked again as the turn starts, since the person can take the tab or call it off by then. */
    stands: async (one: Starts) => {
      const wait = await workspace(limitWaitOf(one.application));
      if (wait?.afterRun !== one.afterRun || new Date(wait.dueAt).getTime() > (await now()))
        return false;
      return holds(one);
    },
    alike: async ({ application }: Starts) => {
      const job = await workspace(jobOf(application));
      return job !== undefined && agentStands(options, job, agentOf(job.picked));
    },
    end: async (one: Starts) => {
      // One that joined the line since has its yes there, which the line ends itself.
      const still = await workspace(limitWaitOf(one.application));
      if (still?.afterRun === one.afterRun) await lapses(one);
    },
  };
}

type Asks = ReturnType<typeof asksOf>;

/** What becomes of one wait: it stands, it is over for the person to see, or it goes on. */
function waitActs(options: LimitWatchOptions, asks: Asks, again: () => Promise<void>) {
  const { workspace, goOn, failed } = options;
  const { now, resetOf, stands, alike, end } = asks;
  // The runs whose application goes on, whose turns can wait for a tab before one begins.
  const going = new Set<number>();
  // Those that went on already with their application, so a wait of theirs that still stands began
  // no turn. A run's number can come again once its application is deleted.
  const went = new Map<number, number>();
  // When each wait was to end at the last look, which an early end of its snooze leaves behind.
  const seen = new Map<number, number>();
  /** Ends a wait that began no turn, unless a snooze pressed just then made it last longer. */
  const unstarted = async (wait: LimitWait) => {
    const still = await workspace(limitWaitOf(wait.application));
    if (still === undefined || new Date(still.dueAt).getTime() <= (await now())) await end(wait);
    else void again();
  };
  const goes = async (wait: LimitWait) => {
    const { application, afterRun } = wait;
    try {
      const link = await workspace(sourceUrlOf(application));
      await goOn({ application, link, atReset: resetOf(wait) }, () => stands(wait));
    } finally {
      going.delete(afterRun);
      went.set(afterRun, application);
      // The look ends what began no turn, and tries again while the workspace is busy.
      await again();
    }
  };
  const due = async (wait: LimitWait) => {
    if (!(await stands(wait))) return unstarted(wait);
    going.add(wait.afterRun);
    void goes(wait).catch(failed);
  };
  return {
    /**
     * Acts on each of `waits`, and answers how long the next one lasts still. One whose time came
     * before `startedAt`, while the app was closed, starts nothing.
     */
    pass: async (waits: readonly LimitWait[], startedAt: number): Promise<number | undefined> => {
      const at = await now();
      const last: number[] = [];
      const stand = new Set(waits.map(({ afterRun }) => afterRun));
      for (const run of went.keys()) if (!stand.has(run)) went.delete(run);
      for (const one of waits.filter(({ afterRun }) => !going.has(afterRun))) {
        const time = new Date(one.dueAt).getTime();
        const over = Math.max(time, seen.get(one.afterRun) ?? time);
        const passed = over <= startedAt || at - over > LATEST_MS;
        seen.set(one.afterRun, time > at ? time : over);
        const ms = time + AFTER_RESET_MS - at;
        if (went.get(one.afterRun) === one.application) {
          // The person is told in place of a wait nothing ends.
          await unstarted(one);
          went.delete(one.afterRun);
          continue;
        }
        if (passed || !(await alike(one))) await end(one);
        else if (ms <= 0) await due(one);
        else last.push(ms);
      }
      return last.length === 0 ? undefined : Math.min(...last);
    },
    used: async (application: number) => {
      const one = await workspace(limitWaitOf(application));
      if (one === undefined || going.has(one.afterRun)) return;
      if ((await workspace(dueTurn(application))) === "fill") await end(one);
    },
  };
}

/** Stands for a yes the person gave at the computer, which no phone takes along. */
const AT_COMPUTER = () => true;

/** How the person gives a yes, and what ends the yeses of a phone or an account. */
function yesActs(
  { workspace, yesPhones }: Pick<LimitWatchOptions, "workspace" | "yesPhones">,
  { holds, lapses }: Asks,
) {
  return {
    wait: async (application: number, run: number, still?: () => boolean) => {
      // The person's own press at the computer takes the place of a phone's, whichever came first.
      if (yesPhones.get(run) !== AT_COMPUTER) yesPhones.set(run, still ?? AT_COMPUTER);
      return (
        (await holds({ application, afterRun: run })) && workspace(waitForReset(application, run))
      );
    },
    phonesChanged: async () => {
      for (const one of await workspace(limitYeses))
        if (phoneGone(yesPhones, one.afterRun)) await lapses(one);
    },
    signInChanged: async (ofAccount: (used: AgentUsed) => boolean) => {
      for (const one of await workspace(limitYeses)) {
        const job = await workspace(jobOf(one.application));
        const used = job === undefined ? undefined : lastAgent(job);
        if (used !== undefined && ofAccount(used)) await lapses(one);
      }
    },
  };
}

/** Runs the looks and the page's calls one at a time, so no wait is read as it was before a call. */
function queue(failed: (error: unknown) => void) {
  let last: Promise<unknown> = Promise.resolve();
  return {
    /** Runs `step` after those before it. Whoever asked hears of its failure. */
    asks: <T>(step: () => Promise<T>): Promise<T> => {
      const done = last.then(step);
      last = done.catch(() => undefined);
      return done;
    },
    adds: (step: () => Promise<void>, stopped = failed): Promise<void> => {
      const done = last.then(step).catch(stopped);
      last = done;
      return done;
    },
  };
}

export function limitWatch(options: LimitWatchOptions): LimitWatch {
  const { workspace, gone, failed, changed } = options;
  const asks = asksOf(options);
  const acts = { ...waitActs(options, asks, () => look()), ...yesActs(options, asks) };
  const steps = queue(failed);
  let started = false;
  let startedAt: number | undefined;
  let failures = 0;
  let known: ReadonlySet<number> = new Set();
  let callOff: (() => void) | undefined;
  // The number of the wait that runs now, or that ran out last.
  let latest = 0;

  const wait = (ms: number) => {
    callOff?.();
    latest += 1;
    const mine = latest;
    callOff = options.later(() => look(mine), Math.min(ms, LONGEST_WAIT_MS));
  };
  const check = async () => {
    if (gone()) return;
    startedAt ??= await workspace(Clock.currentTimeMillis);
    const waits = await workspace(limitWaits);
    known = new Set(waits.map(({ application }) => application));
    const next = await acts.pass(waits, startedAt);
    failures = 0;
    if (next === undefined) callOff?.();
    else wait(next);
  };
  const stopped = (error: unknown, after: number | undefined) => {
    // A change can set off a look at any moment. Only the one after its wait is the next try.
    if (failures > 0 && after !== latest) return;
    failures += 1;
    // Told once, as a workspace that is only busy works again by the second look.
    if (failures === 2) failed(error);
    wait(Math.min(AGAIN_MS * 2 ** (failures - 1), LONGEST_AGAIN_MS));
  };
  /** Looks, `after` the wait of that number, or for a change when there is none. */
  const look = (after?: number) =>
    started ? steps.adds(check, (error) => stopped(error, after)) : Promise.resolve();
  const asked = async <T>(application: number, call: () => Promise<T>) => {
    const answer = await steps.asks(call);
    changed(application);
    return answer;
  };
  return {
    start: () => {
      started = true;
      return look();
    },
    look: () => look(),
    wait: (application, run, still) => asked(application, () => acts.wait(application, run, still)),
    phonesChanged: () => steps.adds(acts.phonesChanged),
    callOff: (application) => asked(application, () => workspace(endYes(application))),
    // Asked at every press in a page, and few are of one that waits.
    used: (application) =>
      known.has(application) ? steps.adds(() => acts.used(application)) : Promise.resolve(),
    signInChanged: (ofAccount) => steps.asks(() => acts.signInChanged(ofAccount)),
  };
}
