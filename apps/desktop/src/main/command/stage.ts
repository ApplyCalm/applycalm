// How far an application has come, for `start --wait` of the command line tool (ARCHITECTURE §9).
import {
  type ApplicationStatus,
  AT_WORK,
  listApplications,
  statusOf,
} from "@applycalm/core/applications";
import { type Attention, statusStands } from "@applycalm/core/attention";
import { goesOnAtReset } from "@applycalm/core/limit-waits";
import { waitsUnanswered } from "@applycalm/core/next-step";
import { lastWord } from "@applycalm/core/page-waits";
import { closedBeforeApplying } from "@applycalm/core/postings";
import { anyAtWork, cutOff, goesOn } from "@applycalm/core/resume";
import { runsOf } from "@applycalm/core/runs";
import { waitsInLine } from "@applycalm/core/waiting-line";
import { Effect } from "effect";

/** Where the wait ends. Each has an exit code of its own (run.ts). */
export type EndStage = "ready" | "failed" | "needsYou" | "stopped";
/**
 * `goingOn` while a turn of it works. `waits` while it waits its turn, in the line, behind the one
 * the app took up first after a quit, or for the reset of a usage limit the person said yes to. `cutOff` while the app is to take its turn up after a quit,
 * and `idle` while nothing says whose move it is: the app then starts a turn soon, or never.
 */
export type Stage = EndStage | "goingOn" | "waits" | "cutOff" | "idle";

const ENDS: ReadonlySet<string> = new Set<EndStage>(["ready", "failed", "needsYou", "stopped"]);
export const isEnd = (stage: Stage): stage is EndStage => ENDS.has(stage);

interface Come {
  readonly stage: Stage;
  /** What the application waits on the person for, or how its agent failed. */
  readonly needs?: Attention;
}

const come = (stage: Stage, needs?: Attention): Come =>
  needs === undefined ? { stage } : { stage, needs };

/** The stage of an application at `status` that asks nothing of the person by a card or a failure. */
const quietStage = (application: number, status: ApplicationStatus) =>
  Effect.gen(function* () {
    const last = (yield* runsOf(application)).at(-1);
    if (last?.state === "working") return "goingOn";
    if ((yield* waitsInLine(application)) || (yield* goesOnAtReset(application))) return "waits";
    // The app takes most of these up when it opens, one after another, and leaves the others to
    // Continue.
    if (cutOff(last) !== undefined) {
      const goes = (yield* goesOn).some((one) => one.application === application);
      if (!goes) return "needsYou";
      return (yield* anyAtWork) ? "waits" : "cutOff";
    }
    // They go on by hand from here, so no turn comes by itself.
    if (yield* statusStands(application))
      return status === "ready" ? "ready" : status === "needs_you" ? "needsYou" : "stopped";
    if (lastWord(last?.events ?? [])?.kind === "ended") return "stopped";
    // Their answer or request ends this status at once, so here no turn comes by itself.
    return status === "needs_you" ? "needsYou" : "idle";
  });

export const stageOf = (application: number) =>
  Effect.gen(function* () {
    const status = yield* statusOf(application);
    if (status === "archived" || (yield* closedBeforeApplying(application))) return come("stopped");
    if (status !== "inbox" && !AT_WORK.includes(status)) return come("ready");
    const needs = yield* waitsUnanswered(application);
    if (needs?.kind === "ready" || needs?.kind === "failed") return come(needs.kind, needs);
    if (needs !== undefined) return come("needsYou", needs);
    return come(yield* quietStage(application, status));
  });

/** The application the person started from `link` at `since` or later, if they did. */
export const startedFrom = (link: string, since: string) =>
  Effect.map(
    listApplications,
    (all) =>
      all
        .filter(({ sourceUrl, createdAt }) => sourceUrl === link && createdAt >= since)
        .toSorted((one, other) => one.id - other.id)[0]?.id,
  );
