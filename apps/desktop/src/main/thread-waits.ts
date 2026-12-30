// How the agent of one application waits for the work on another one to end (ARCHITECTURE §3.6). It
// only looks: nothing here starts, stops or hurries the other application.
import { statusOf } from "@applycalm/core/applications";
import { attentionOf } from "@applycalm/core/attention";
import { goesOnAtReset } from "@applycalm/core/limit-waits";
import { waitsOrNext } from "@applycalm/core/next-step";
import { runsOf } from "@applycalm/core/runs";
import { resting } from "@applycalm/core/settle";
import { waitsInLine } from "@applycalm/core/waiting-line";
import type { ThreadCalls, ThreadWork } from "@applycalm/harness-bridge/tools/threads";
import { Effect } from "effect";
import type { TurnRun } from "./job-browser.ts";
import { activityOf, type Runs } from "./job-tools.ts";
import { within } from "./proposed-jobs.ts";

type Waited = Pick<Runs, "working" | "driven" | "going" | "line"> & {
  readonly options: Pick<Runs["options"], "workspace">;
};

/** How long after a look at the other application the next one is, and the one that makes sure. */
const LOOKS = { lookMs: 1000, againMs: 250 };

/**
 * Whether `application` says that it needs the person where nothing of its runs does, as one that no
 * turn started for yet, or whose agent the person stopped.
 */
const asksForThem = (application: number) =>
  Effect.gen(function* () {
    if ((yield* resting).has(application)) return false;
    return (yield* statusOf(application)) === "needs_you";
  }).pipe(Effect.catchTag("ApplicationNotFound", () => Effect.succeed(false)));

/** How the work on `application` stands now. */
const workOf = (runs: Waited, application: number) =>
  Effect.gen(function* () {
    // Its agent stands still until the person answers. Any other card leaves the agent at work, that
    // of an application it suggests too.
    const waits = yield* attentionOf(application);
    if (waits?.request === true && waits.suggestion !== true) return "needsPerson";
    const last = (yield* runsOf(application)).at(-1);
    const works = runs.line?.atWork(application) === true || last?.state === "working";
    if (works || activityOf(runs, application).working) return "working";
    // A request that waits in the line is going on too, so this comes before those.
    if ((yield* waitsInLine(application)) || (yield* goesOnAtReset(application))) return "inLine";
    if (runs.going.goingOn(application)) return "working";
    if ((yield* waitsOrNext(application)) !== undefined) return "needsPerson";
    return (yield* asksForThem(application)) ? "needsPerson" : "idle";
  });

/** Waits `holdMs`, or until `signal`. */
const aMoment = (holdMs: number, signal: AbortSignal) =>
  within(new Promise<void>(() => {}), undefined, { holdMs, signal });

/**
 * The waits of the turn `scope`. Its end ends each of them, as the end of the agent's call does, and
 * as the person does once looking is no longer `allowed`.
 */
export function threadWaits(
  runs: Waited,
  { ended }: Pick<TurnRun, "ended">,
  allowed: ThreadCalls["allowed"],
  { lookMs, againMs } = LOOKS,
): ThreadCalls["wait"] {
  return async (application, ms, signal): Promise<ThreadWork> => {
    const over = AbortSignal.any([ended, signal, AbortSignal.timeout(ms)]);
    // The person's answer is kept a moment before the turn it starts, so a rest is looked at twice.
    for (let before: ThreadWork["work"] | undefined; ;) {
      const work = await runs.options.workspace(workOf(runs, application));
      const works = work === "working";
      const ends = over.aborted || !(await allowed());
      if (ends || (!works && work === before)) return { work, timedOut: works };
      before = work;
      await aMoment(works ? lookMs : againMs, over);
    }
  };
}
