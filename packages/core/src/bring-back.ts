// "Bring this CV back": the application a fork came from gets the fork's tailored CV as changes its
// person reads before and after, each on or off, as if the agent had proposed them there. Every line
// still points to the profile, as the changes are the fork's own (T3_FEATURES row 42).
import { Clock, Data, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { applicationLanguage, AT_WORK, statusOf } from "./applications.ts";
import { closedBeforeApplying } from "./postings.ts";
import { familyOf, type Member } from "./fork-hold.ts";
import { tailoredOf } from "./fork-start.ts";
import { endYes } from "./limit-yes.ts";
import { cvStep, sinceCard } from "./page-waits.ts";
import { type RunEvent, WorkStatus } from "./run-events.ts";
import { append, changeApplication, rewriteEvents, runsOf, type StoredRun } from "./runs.ts";

/**
 * Why the CV can't go back: that application was sent or may have been, is archived, its posting
 * closed, a turn of it works or waits in the line, or its form has its own CV already.
 */
export const NoBringBack = Schema.Literals(["sent", "archived", "closed", "working", "form"]);
export type NoBringBack = typeof NoBringBack.Type;

/** The CV of a fork can't go back to the application it came from, for `reason`. */
export class BringBackRefused extends Data.TaggedError("BringBackRefused")<{
  readonly reason: NoBringBack | "none";
}> {}

/** The application holds no CV brought back that its person could still give up. */
export class NothingBrought extends Data.TaggedError("NothingBrought")<{ readonly id: number }> {}

const IN_FORM: readonly RunEvent["kind"][] = ["filled", "attached", "handoff", "question", "held"];

/** Whether the agent began the form since the CV was approved, or a page holds a form for Send it. */
function formBegun(runs: readonly StoredRun[]): boolean {
  const card = sinceCard(runs);
  const approved = card.findLastIndex((event) => event.kind === "tailorApproved");
  const since = approved === -1 ? [] : card.slice(approved);
  if (since.some((event) => IN_FORM.includes(event.kind))) return true;
  const held = runs
    .flatMap((run) => run.events)
    .findLast(({ kind }) => kind === "held" || kind === "heldEnded" || kind === "heldLetGo");
  return held?.kind === "held";
}

const inLine = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`SELECT 1 FROM waiting_line WHERE application_id = ${application}`;
    return rows.length > 0;
  });

/** Why `origin` takes no CV now, or undefined when it does. */
const refusalOf = (origin: Member) =>
  Effect.gen(function* () {
    if (origin.sent !== null) return "sent" as const;
    if (!AT_WORK.includes(origin.status)) return "archived" as const;
    if (yield* closedBeforeApplying(origin.id)) return "closed" as const;
    const runs = yield* runsOf(origin.id);
    if (runs.some(({ state }) => state === "working") || (yield* inLine(origin.id)))
      return "working" as const;
    return formBegun(runs) ? ("form" as const) : undefined;
  });

/**
 * Where the tailored CV of `fork` can go back to, with why not now if so, or undefined for an
 * application that is no fork, whose first one is deleted, or that has no changes to bring.
 */
export const bringBackOf = (fork: number) =>
  Effect.gen(function* () {
    const family = yield* familyOf(fork);
    const own = family.find(({ id }) => id === fork);
    const origin = family.find(({ id }) => id === own?.cameFrom);
    if (origin === undefined) return undefined;
    const runs = yield* runsOf(fork);
    const step = cvStep(runs);
    const tailored = step === "changes" || step === "approved" ? tailoredOf(runs) : undefined;
    if (tailored === undefined) return undefined;
    return { origin, tailored, refused: yield* refusalOf(origin) };
  });

const isWork = Schema.is(WorkStatus);

/** The changes brought to `runs` last, while they still wait on the person as they came. */
export function broughtIn(runs: readonly StoredRun[]) {
  const last = sinceCard(runs).findLast(
    ({ kind }) => kind === "tailor" || kind === "tailorAsked" || kind === "tailorApproved",
  );
  return last?.kind === "tailor" && last.brought !== undefined
    ? { at: last.at, ...last.brought }
    : undefined;
}

/** Takes the CV brought to `application` last out again, with the CV it had before back in place. */
const giveUp = (application: number) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const brought = broughtIn(runs);
    if (brought === undefined || runs.some(({ state }) => state === "working"))
      return yield* new NothingBrought({ id: application });
    const { at, cv, language, status } = brought;
    // The two events were kept at one time, on one run.
    for (const run of runs.filter(({ events }) => events.some((event) => event.at === at)))
      yield* rewriteEvents(run.id, (event) =>
        event.at === at && (event.kind === "cvChoice" || event.kind === "tailor")
          ? undefined
          : event,
      );
    return yield* changeApplication(application, { cv_id: cv, language, status });
  });

/** Keeps the CV `application` had, in place of the one brought to it. */
export const keepOwnCv = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.withTransaction(giveUp(application));
  });

/**
 * Puts the tailored CV of `fork` before the person in the application it came from, whose number it
 * answers. Nothing there changes until they approve it: `keepOwnCv` gives back what it had. A CV
 * brought before, and not approved, makes way first.
 */
export const bringBack = (fork: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const bringing = Effect.gen(function* () {
      const found = yield* bringBackOf(fork);
      if (found === undefined) return yield* new BringBackRefused({ reason: "none" });
      const { origin, tailored, refused } = found;
      if (refused !== undefined) return yield* new BringBackRefused({ reason: refused });
      if (broughtIn(yield* runsOf(origin.id)) !== undefined) yield* giveUp(origin.id);
      // Its turn is due no more, so nothing goes on at the reset of a usage limit.
      yield* endYes(origin.id);
      const last = (yield* runsOf(origin.id)).at(-1);
      const status = yield* statusOf(origin.id);
      if (last === undefined || !isWork(status))
        return yield* new BringBackRefused({ reason: "none" });
      const before = {
        cv: yield* cvOf(origin.id),
        language: yield* applicationLanguage(origin.id),
      };
      yield* append(last.id, [
        { kind: "cvChoice", cv: tailored.cv, at },
        { kind: "tailor", ...tailored, brought: { fork, ...before, status }, at },
      ]);
      const language = yield* applicationLanguage(fork);
      yield* changeApplication(origin.id, { cv_id: tailored.cv, language, status: "needs_you" });
      return origin.id;
    });
    return yield* sql.withTransaction(bringing);
  });

const cvOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ cv: number | null }>`
      SELECT cv_id AS cv FROM applications WHERE id = ${application}
    `;
    return row?.cv ?? null;
  });
