// Goes on with each application that waits for the reset of its usage limit (T3_FEATURES §2), by
// the person's yes. One timer waits for the next reset, as follow-up-watch.ts waits for a day.
import type { AgentChoice } from "@applycalm/core/agent-choices";
import { dueTurn } from "@applycalm/core/fit";
import {
  endWait,
  type LimitWait,
  limitWaitOf,
  limitWaits,
  waitForReset,
} from "@applycalm/core/limit-waits";
import type { AgentUsed } from "@applycalm/core/run-events";
import { Clock } from "effect";
import { sameLimit } from "../shared/limits.ts";
import { LONGEST_WAIT_MS } from "./follow-up-watch.ts";
import type { GoesOnAtReset } from "./job-resume.ts";
import { leavesTab, type TabNow } from "./phone-retry.ts";
import { type RunAgent, shownAgent } from "./run-agent.ts";
import { type StoredJob, storedJob } from "./stored-job.ts";
import type { Workspace } from "./workspace.ts";

// A vendor's clock and the computer's own differ by a few seconds.
const AFTER_RESET_MS = 5000;
// How long after a failed look it runs once more.
const AGAIN_MS = 5000;
// As T3 Code does: a computer that slept longer than this goes on with nothing unseen.
const LATEST_MS = 24 * 60 * 60 * 1000;

export interface LimitWatchOptions {
  readonly workspace: Workspace;
  readonly agentOf: (picked: AgentChoice | undefined) => RunAgent;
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
  /** Keeps the person's yes to go on with `application` at its reset, and answers if it waits. */
  readonly wait: (application: number) => Promise<boolean>;
  /** The person calls the wait off. The turn of `application` stays due. */
  readonly callOff: (application: number) => Promise<void>;
  /** Ends each wait whose time came while the app was closed, and waits for the others. */
  readonly start: () => Promise<void>;
  /** Looks again after a change, or after the computer woke. It does nothing before the start. */
  readonly look: () => Promise<void>;
  /** The person pressed in a page of `application`, which its fill then takes only on Hand back. */
  readonly used: (application: number) => Promise<void>;
}

// A search goes to the model the person saw as they started it, and a Codex search names none.
const searchModel = ({ openCode, cli, model }: Pick<AgentUsed, "openCode" | "cli" | "model">) =>
  openCode || cli ? model : null;

/**
 * Whether `job` can go on by itself: a turn is due, and its agent spends the limit its last run
 * ended at, as it did when the person said yes.
 */
export function goesOnAlike(job: StoredJob, agentOf: LimitWatchOptions["agentOf"]): boolean {
  if (job.due === "none" || job.due === "noCv") return false;
  const used = job.runs.at(-1)?.events.find((event) => event.kind === "agentUsed");
  if (used === undefined) return false;
  const agent = shownAgent(agentOf(job.picked));
  return (
    sameLimit(used, agent) && (job.due !== "search" || searchModel(used) === searchModel(agent))
  );
}

/** What becomes of one wait: it stands, it is over for the person to see, or it goes on. */
function waitActs({ workspace, agentOf, tabNow, goOn, changed, failed, gone }: LimitWatchOptions) {
  // The runs whose application goes on, whose turns can wait for a tab before one begins.
  const going = new Set<number>();
  const end = async ({ application, afterRun }: LimitWait) => {
    const still = await workspace(limitWaitOf(application));
    if (still?.afterRun !== afterRun) return;
    await workspace(endWait(application));
    changed(application);
  };
  /** Asked again as the turn starts, since the person can take the tab or call it off by then. */
  const stands = async ({ application, afterRun }: LimitWait) => {
    const now = await workspace(Clock.currentTimeMillis);
    const wait = await workspace(limitWaitOf(application));
    if (wait?.afterRun !== afterRun || new Date(wait.dueAt).getTime() > now) return false;
    if (!goesOnAlike(await workspace(storedJob(application)), agentOf)) return false;
    return leavesTab(workspace, application, () => tabNow(application)).stands();
  };
  const goes = async (wait: LimitWait) => {
    const { sourceUrl } = (await workspace(storedJob(wait.application))).application;
    try {
      await goOn({ application: wait.application, link: sourceUrl }, () => stands(wait));
    } finally {
      going.delete(wait.afterRun);
      // No turn began, so the person is told in place of a wait nothing ends.
      if (!gone()) await end(wait);
    }
  };
  const alike = async (application: number) =>
    goesOnAlike(await workspace(storedJob(application)), agentOf);
  const due = async (wait: LimitWait) => {
    if (!(await stands(wait))) return end(wait);
    going.add(wait.afterRun);
    void goes(wait).catch(failed);
  };
  return {
    /** Acts on each of `waits`, and answers how long the next one lasts still. */
    pass: async (waits: readonly LimitWait[], first: boolean): Promise<number | undefined> => {
      const now = await workspace(Clock.currentTimeMillis);
      const last: number[] = [];
      for (const one of waits.filter(({ afterRun }) => !going.has(afterRun))) {
        const ms = new Date(one.dueAt).getTime() + AFTER_RESET_MS - now;
        const passed = ms <= 0 && (first || ms < -LATEST_MS);
        if (passed || !(await alike(one.application))) await end(one);
        else if (ms <= 0) await due(one);
        else last.push(ms);
      }
      return last.length === 0 ? undefined : Math.min(...last);
    },
    wait: async (application: number) =>
      (await alike(application)) && workspace(waitForReset(application)),
    used: async (application: number) => {
      const one = await workspace(limitWaitOf(application));
      if (one === undefined || going.has(one.afterRun)) return;
      if ((await workspace(dueTurn(application))) === "fill") await end(one);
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
  const acts = waitActs(options);
  const steps = queue(failed);
  let started = false;
  let looked = false;
  let failedBefore = false;
  let known: ReadonlySet<number> = new Set();
  let callOff: (() => void) | undefined;

  const wait = (ms: number) => {
    callOff?.();
    callOff = options.later(look, Math.min(ms, LONGEST_WAIT_MS));
  };
  const check = async () => {
    if (gone()) return;
    const waits = await workspace(limitWaits);
    known = new Set(waits.map(({ application }) => application));
    const next = await acts.pass(waits, !looked);
    [looked, failedBefore] = [true, false];
    if (next === undefined) callOff?.();
    else wait(next);
  };
  const stopped = (error: unknown) => {
    if (failedBefore) failed(error);
    else wait(AGAIN_MS);
    failedBefore = !failedBefore;
  };
  const look = () => (started ? steps.adds(check, stopped) : Promise.resolve());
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
    look,
    wait: (application) => asked(application, () => acts.wait(application)),
    callOff: (application) => asked(application, () => workspace(endWait(application))),
    // Asked at every press in a page, and few are of one that waits.
    used: (application) =>
      known.has(application) ? steps.adds(() => acts.used(application)) : Promise.resolve(),
  };
}
