// The forms the guard held in the person's tab, and how each ended, which the feed shows as one
// line for each tab, with Send it (ARCHITECTURE §4.4).
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { RunEvent } from "./run-events.ts";
import { append, runsOf } from "./runs.ts";

/** A form held: its id, the id of its tab, and the site it goes to. */
export interface HeldNote {
  readonly form: string;
  readonly tab: number;
  readonly site: string;
}

/** How the held form `form` ended: sent after Send it, or not. */
export interface HeldEnd {
  readonly form: string;
  readonly sent: boolean;
}

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/**
 * Notes the event `made` gives at this time on the last run of `application`, ended or not, in one
 * transaction, as `append` reads the run's events and writes them back.
 */
const noteOnLast = (application: number, made: (at: string) => RunEvent) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const last = (yield* runsOf(application)).at(-1);
      if (last === undefined) yield* Effect.die(new Error("No run to note the held form on."));
      else yield* append(last.id, [made(yield* now)]);
    });
    yield* sql.withTransaction(noting);
  });

/** Notes on the last run of `application` that a page of its tab sent the form `held`. */
export const noteHeld = (application: number, held: HeldNote) =>
  noteOnLast(application, (at) => ({ kind: "held", ...held, at }));

/** Notes on the last run of `application` how a form it held ended. */
export const noteHeldEnded = (application: number, end: HeldEnd) =>
  noteOnLast(application, (at) => ({ kind: "heldEnded", ...end, at }));
