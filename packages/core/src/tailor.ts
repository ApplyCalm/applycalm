// Tailoring the CV the person chose for the job (ARCHITECTURE §7, step 3): the changes a tailoring
// turn kept wait on the person, who keeps some and approves the CV, which is saved as a PDF.
// Claude chose these shapes on 2026-12-03 while the owner was away (PROGRESS, Questions 13).
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { EntryKeptOut, listCvs } from "./cvs.ts";
import { listEntries } from "./profile.ts";
import type { KeptPatch } from "./run-events.ts";
import { append, changeStatus, RunNotFound, runsOf } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** The person has not chosen a CV for the application, so there is nothing to tailor. */
export class NoCvChosen extends Data.TaggedError("NoCvChosen")<{ readonly id: number }> {}

/** The application's CV was tailored already: a job keeps one tailoring's changes. */
export class TailoringKept extends Data.TaggedError("TailoringKept")<{ readonly id: number }> {}

/** No tailored CV waits on the person's approval. */
export class NoTailoringWaiting extends Data.TaggedError("NoTailoringWaiting")<{
  readonly id: number;
}> {}

/** The person kept a change the tailoring does not hold, or one change twice. */
export class NoSuchChange extends Data.TaggedError("NoSuchChange")<{ readonly index: number }> {}

/** The skills a CV prints: its entries' skills, each once, in the CV's order. */
export const cvSkills = (shown: readonly { readonly skills: readonly string[] }[]): string[] => [
  ...new Set(shown.flatMap((entry) => entry.skills)),
];

/** A CV as tailoring changes it: its summary, the skills it prints and each entry's bullets. */
export const tailorableOf = (
  summary: string,
  shown: readonly {
    readonly id: number;
    readonly bullets: readonly string[];
    readonly skills: readonly string[];
  }[],
) => ({
  summary,
  skills: cvSkills(shown),
  entries: shown.map((entry) => ({ id: entry.id, bullets: entry.bullets })),
});

/** The CV the person chose for `application`, by its id. */
const chosenCv = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ cv: Schema.NullOr(Schema.Int) }),
      execute: (key) => sql`SELECT cv_id AS cv FROM applications WHERE id = ${key}`,
    });
    const found = yield* find(application);
    if (Option.isNone(found) || found.value.cv === null)
      return yield* new NoCvChosen({ id: application });
    return found.value.cv;
  });

// A stale CV can still list an excluded entry. Checking citations alone would leave its
// original words in the task and the printed CV. Both callers read inside their transaction.
export const cvForTailoring = (id: number) =>
  Effect.gen(function* () {
    const cv = (yield* listCvs).find((found) => found.id === id);
    if (cv === undefined) return yield* Effect.die(new Error(`No CV ${id} to tailor.`));
    const entries = yield* listEntries;
    for (const entryId of cv.entryIds) {
      const entry = entries.find((held) => held.id === entryId);
      if (entry === undefined)
        return yield* Effect.die(new Error(`CV ${id} lists entry ${entryId}, which is gone.`));
      if (!entry.useInCvs) return yield* new EntryKeptOut({ id: entryId });
    }
    return { cv, entries };
  });

/**
 * The CV the person chose for `application` as tailoring changes it: its summary, the skills it
 * prints and each entry it shows with its bullets, and the entries a change may cite, those the
 * person lets CVs use (PROGRESS, Questions 6).
 */
export const tailoringOf = (application: number) =>
  Effect.gen(function* () {
    const id = yield* chosenCv(application);
    const { cv, entries } = yield* cvForTailoring(id);
    const shown = cv.entryIds.flatMap((entry) => entries.filter((held) => held.id === entry));
    return {
      cv: id,
      tailorable: tailorableOf(cv.summary, shown),
      citable: entries.filter((entry) => entry.useInCvs).map((entry) => entry.id),
    };
  });

/** The tailoring of `application` and the run it is in, the last one first. */
const tailorings = (application: number) =>
  Effect.map(runsOf(application), (runs) =>
    runs
      .flatMap((run) => run.events.map((event) => ({ run: run.id, event })))
      .flatMap(({ run, event }) =>
        event.kind === "tailor" || event.kind === "tailorApproved" ? [{ run, event }] : [],
      )
      .toReversed(),
  );

/** The changes a tailoring turn kept for `application` that wait on the person, with their run. */
export const waitingTailoring = (application: number) =>
  Effect.map(tailorings(application), ([last]) =>
    last?.event.kind === "tailor"
      ? { run: last.run, cv: last.event.cv, patches: last.event.patches }
      : undefined,
  );

/** The application of run `id`. */
const applicationOfRun = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ application: Schema.Int }),
      execute: (key) => sql`SELECT application_id AS application FROM agent_runs WHERE id = ${key}`,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return yield* new RunNotFound({ id });
    return found.value.application;
  });

/**
 * Keeps the changes a tailoring turn of run `id` proposed last, each checked by the CV engine. The
 * turn may have ended, as when Codex stopped after the call, and the changes still wait on the
 * person, as an import's proposal does (ARCHITECTURE §7, step 1).
 */
export const keepTailoring = (id: number, patches: readonly KeptPatch[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const keeping = Effect.gen(function* () {
      const application = yield* applicationOfRun(id);
      const cv = yield* chosenCv(application);
      if ((yield* tailorings(application)).length > 0)
        yield* new TailoringKept({ id: application });
      yield* append(id, [{ kind: "tailor", cv, patches, at: happened }]);
      yield* changeStatus(application, "needs_you");
    });
    yield* sql.withTransaction(keeping);
  });

/** Fails unless `kept` names each change of `patches` at most once, by its place. */
const keptOf = (patches: readonly KeptPatch[], kept: readonly number[]) =>
  Effect.forEach(kept, (index, at) =>
    Number.isInteger(index) && index >= 0 && index < patches.length && kept.indexOf(index) === at
      ? Effect.void
      : Effect.fail(new NoSuchChange({ index })),
  );

/** The tailoring that waits on the person, or the failure that none does. */
const shownTailoring = (application: number) =>
  Effect.gen(function* () {
    const waiting = yield* waitingTailoring(application);
    if (waiting === undefined) return yield* new NoTailoringWaiting({ id: application });
    return waiting;
  });

/**
 * Keeps the person's approval of the waiting tailored CV of `application`: the changes kept, by
 * their place, and the PDF saved from them in the application's folder as `file`.
 */
export const approveTailoring = (application: number, kept: readonly number[], file: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const happened = yield* now;
    const approving = Effect.gen(function* () {
      const waiting = yield* shownTailoring(application);
      yield* keptOf(waiting.patches, kept);
      yield* append(waiting.run, [{ kind: "tailorApproved", kept, file, at: happened }]);
      yield* changeStatus(application, "in_progress");
    });
    yield* sql.withTransaction(approving);
  });
