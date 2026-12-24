// How far an application has come, for `start --wait` of the command line tool (ARCHITECTURE §9).
import { AT_WORK, listApplications, statusOf } from "@applycalm/core/applications";
import { type Attention, attentionOf } from "@applycalm/core/attention";
import { runsOf } from "@applycalm/core/runs";
import { Effect } from "effect";

/** Where the wait ends. Each has an exit code of its own (run.ts). */
export type EndStage = "ready" | "failed" | "needsYou" | "stopped";
export type Stage = EndStage | "goingOn";

interface Come {
  readonly stage: Stage;
  /** What the application waits on the person for, or how its agent failed. */
  readonly needs?: Attention;
}

const come = (stage: Stage, needs?: Attention): Come =>
  needs === undefined ? { stage } : { stage, needs };

/** Whether the last turn of `application` ended for good: by the person, or as its posting closed. */
const wasStopped = (application: number) =>
  Effect.map(runsOf(application), (runs) => {
    const last = runs.at(-1);
    return last !== undefined && last.state !== "working" && last.events.at(-1)?.kind === "ended";
  });

/** Between two turns, and before the first, an application is going on. */
export const stageOf = (application: number) =>
  Effect.gen(function* () {
    const status = yield* statusOf(application);
    if (status === "archived") return come("stopped");
    if (status !== "inbox" && !AT_WORK.includes(status)) return come("ready");
    const needs = yield* attentionOf(application);
    if (needs?.kind === "ready" || needs?.kind === "failed") return come(needs.kind, needs);
    if (needs !== undefined) return come("needsYou", needs);
    return come((yield* wasStopped(application)) ? "stopped" : "goingOn");
  }).pipe(
    // The person deleted it meanwhile.
    Effect.catchTag("ApplicationNotFound", () => Effect.succeed(come("stopped"))),
  );

/** The application the person started from `link` at `since` or later, if they did. */
export const startedFrom = (link: string, since: string) =>
  Effect.map(
    listApplications,
    (all) =>
      all
        .filter(({ sourceUrl, createdAt }) => sourceUrl === link && createdAt >= since)
        .toSorted((one, other) => one.id - other.id)[0]?.id,
  );
