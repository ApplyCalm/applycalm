// "Bring this CV back": the application a fork came from gets the fork's tailored CV as changes its
// person reads before and after, each on or off, as if the agent had proposed them there. Every line
// still points to the profile, as the changes are the fork's own (T3_FEATURES row 42).
import { Clock, Data, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { applicationLanguage, AT_WORK, statusOf } from "./applications.ts";
import { heldForm } from "./attention.ts";
import { closedBeforeApplying } from "./postings.ts";
import { pressOf } from "./compare-cvs.ts";
import { familyOf, type Member } from "./fork-hold.ts";
import { tailoredOf } from "./fork-start.ts";
import { startsNext } from "./forks.ts";
import { endYes } from "./limit-yes.ts";
import { cvStep, sinceCard } from "./page-waits.ts";
import { isKnownEvent, type RunEvent, WorkStatus } from "./run-events.ts";
import { append, changeApplication, rewrite, runsOf, type StoredRun } from "./runs.ts";
import { keptOf } from "./tailor.ts";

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

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** The application holds no CV brought back that its person could still give up. */
export class NothingBrought extends Data.TaggedError("NothingBrought")<{ readonly id: number }> {}

// A form held counts while it waits, and once its site may have it. One that ended unsent says nothing
// of the CV, also as the app runs: the person handed the page back or left it, or a newer form took
// its place.
const IN_FORM: readonly RunEvent["kind"][] = [
  "filled",
  "attached",
  "handoff",
  "question",
  "heldLetGo",
];
const mayBeSent = (event: RunEvent) =>
  event.kind === "heldEnded" && (event.sent || event.noAnswer === true);

/** Whether the agent began the form since the CV was approved, or a page holds a form for Send it. */
function formBegun(runs: readonly StoredRun[]): boolean {
  const card = sinceCard(runs);
  const approved = card.findLastIndex((event) => event.kind === "tailorApproved");
  const since = approved === -1 ? [] : card.slice(approved);
  if (since.some((event) => IN_FORM.includes(event.kind) || mayBeSent(event))) return true;
  return heldForm(runs.flatMap((run) => run.events)) !== undefined;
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

const OF_CV: readonly RunEvent["kind"][] = ["cvChoice", "tailor", "tailorAsked"];

/**
 * The CV brought to `runs` last, until the person approves it, also once they commented on it and a
 * turn answered. `wrote` holds the place in its run of each event that came of it: the choice that
 * opens its card, its changes and the comments, but nothing else a turn said.
 */
function broughtIn(runs: readonly StoredRun[]) {
  const standing = new Set(sinceCard(runs));
  const card = runs.flatMap(({ id, events }) =>
    events.flatMap((event, place) => (standing.has(event) ? [{ run: id, place, event }] : [])),
  );
  if (card.some(({ event }) => event.kind === "tailorApproved")) return undefined;
  const brought = card.flatMap(({ event }) => (event.kind === "tailor" ? [event.brought] : []))[0];
  if (brought === undefined) return undefined;
  return { ...brought, wrote: card.filter(({ event }) => OF_CV.includes(event.kind)) };
}

/** The CV brought to `application` while its person can still give it up, whose `runs` these are. */
export const broughtTo = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    const brought = broughtIn(runs);
    if (brought === undefined || runs.some(({ state }) => state === "working")) return undefined;
    // Past work it may be the CV that was sent, and a turn in the line would start on another.
    if (!AT_WORK.includes(yield* statusOf(application))) return undefined;
    if (yield* closedBeforeApplying(application)) return undefined;
    return (yield* inLine(application)) ? undefined : brought;
  });

/** Takes the CV brought to `application` last out again, with the CV it had before back in place. */
const giveUp = (application: number) =>
  Effect.gen(function* () {
    const at = yield* now;
    const runs = yield* runsOf(application);
    const brought = yield* broughtTo(application, runs);
    if (brought === undefined) return yield* new NothingBrought({ id: application });
    const { cv, language, status, wrote } = brought;
    const [first] = wrote;
    // The turn on the comments is due no more, so none goes on at the reset of a usage limit.
    yield* endYes(application);
    for (const run of new Set(wrote.map((one) => one.run)))
      yield* rewrite(run, (saved) => {
        // `runsOf` counts the events this build knows alone.
        const known = saved.filter(isKnownEvent);
        const gone = new Set<unknown>(
          wrote.flatMap((one) => (one.run === run ? [known[one.place]] : [])),
        );
        return saved.filter((event) => !gone.has(event));
      });
    // The turns since then worked on that CV alone.
    for (const run of runs)
      if (first !== undefined && run.id > first.run)
        yield* append(run.id, [{ kind: "cvGivenUp", at }]);
    return yield* changeApplication(application, { cv_id: cv, language, status });
  });

/**
 * Keeps the CV `application` had, in place of the one brought to it. Answers whether the step after
 * that CV starts, as when the person went on past a notice while the other one waited.
 */
export const keepOwnCv = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      yield* giveUp(application);
      return yield* startsNext(application, yield* runsOf(application));
    });
    return yield* sql.withTransaction(keeping);
  });

/**
 * Puts the tailored CV of `fork` before the person in the application it came from, whose number it
 * answers. Nothing there changes until they approve it: `keepOwnCv` gives back what it had. A CV
 * brought before, and not approved, makes way first. The changes at the places `off` start off.
 */
export const bringBack = (fork: number, off: readonly number[] = []) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const bringing = Effect.gen(function* () {
      const found = yield* bringBackOf(fork);
      if (found === undefined) return yield* new BringBackRefused({ reason: "none" });
      const { origin, tailored, refused } = found;
      if (refused !== undefined) return yield* new BringBackRefused({ reason: refused });
      if ((yield* broughtTo(origin.id, yield* runsOf(origin.id))) !== undefined)
        yield* giveUp(origin.id);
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
      // The two of one press stay together, and this says which version of them the person kept.
      const press = pressOf(yield* runsOf(origin.id));
      const two = press?.with === fork ? { two: { with: fork, kept: fork } } : {};
      yield* keptOf(tailored.patches, off);
      const switched = off.length === 0 ? {} : { off };
      yield* append(last.id, [
        { kind: "cvChoice", cv: tailored.cv, ...two, at },
        { kind: "tailor", ...tailored, brought: { fork, ...before, status, ...switched }, at },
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
