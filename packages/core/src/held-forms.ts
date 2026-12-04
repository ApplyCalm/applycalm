// The forms the guard held in the person's tab, and how each ended, which the feed shows as one
// line for each tab, with Send it (ARCHITECTURE §4.4).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { RunEvent } from "./run-events.ts";
import { append, runsOf, type StoredRun } from "./runs.ts";

/** A form held: its id, and the site it goes to. */
export interface HeldNote {
  readonly form: string;
  readonly site: string;
}

/** How the held form `form` ended: sent after Send it, or not. */
export interface HeldEnd {
  readonly form: string;
  readonly sent: boolean;
}

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** Whether an event notes that the form `form` was held, or how it ended. */
const notesForm = (form: string) => (event: RunEvent) =>
  (event.kind === "held" || event.kind === "heldEnded") && event.form === form;

/** Removes the notes of the held form `form`, held and ended, from the runs of `runs`. */
const dropNote = (runs: readonly StoredRun[], form: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noted = notesForm(form);
    for (const run of runs.filter((each) => each.events.some(noted))) {
      const kept = JSON.stringify(run.events.filter((event) => !noted(event)));
      yield* sql`UPDATE agent_runs SET events_json = ${kept} WHERE id = ${run.id}`;
    }
  });

/**
 * Notes the event `made` gives at this time on the last run of `application`, ended or not, in one
 * transaction, as `append` reads the run's events and writes them back. The note of the held form
 * `replaced` goes first.
 */
const noteOnLast = (application: number, made: (at: string) => RunEvent, replaced?: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const last = runs.at(-1);
      if (last === undefined)
        return yield* Effect.die(new Error("No run to note the held form on."));
      if (replaced !== undefined) yield* dropNote(runs, replaced);
      return yield* append(last.id, [made(yield* now)]);
    });
    yield* sql.withTransaction(noting);
  });

/**
 * Notes on the last run of `application` that a page of its tab sent the form `held`. It takes the
 * line of the form `replaced` the tab held, its end included, so a page that keeps sending cannot
 * fill the feed (ARCHITECTURE §4.4).
 */
export const noteHeld = (application: number, held: HeldNote, replaced?: string) =>
  noteOnLast(application, (at) => ({ kind: "held", ...held, at }), replaced);

/** Notes on the last run of `application` how a form it held ended. */
export const noteHeldEnded = (application: number, end: HeldEnd) =>
  noteOnLast(application, (at) => ({ kind: "heldEnded", ...end, at }));
