// What an application keeps of a form its person sent themselves: Applied by itself once the page
// said the application arrived, or a line that asks while that is not plain (PRD, Journey B step 9).
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { keepMove, statusOf } from "./applications.ts";
import { followMove } from "./follow-ups.ts";
import { familyOf } from "./fork-hold.ts";
import { noteNotApplication } from "./held-forms.ts";
import { closedBeforeApplying } from "./postings.ts";
import { type NewRunEvent, WorkStatus } from "./run-events.ts";
import { append, changeApplication, rewriteEvents, runsOf, type StoredRun } from "./runs.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

const isWork = Schema.is(WorkStatus);

/** Adds `event` to the last run of `application`, in place of the line that asked before. */
const note = (application: number, event: NewRunEvent) =>
  Effect.gen(function* () {
    const runs = yield* runsOf(application);
    const last = runs.at(-1);
    if (last === undefined) yield* Effect.die(new Error("No run to note the form on."));
    else {
      for (const run of runs.filter(({ events }) =>
        events.some(({ kind }) => kind === "maybeSent"),
      ))
        yield* rewriteEvents(run.id, (each) => (each.kind === "maybeSent" ? undefined : each));
      yield* append(last.id, [event]);
    }
  });

/** The last move kept of `application`, by its number, or 0 before the first. */
export const lastMoveOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Schema.Struct({ last: Schema.Int }),
      execute: (key) =>
        sql`SELECT COALESCE(MAX(id), 0) AS last FROM status_moves WHERE application_id = ${key}`,
    });
    return (yield* find(application)).last;
  });

/**
 * Moves `application` to Applied, as `site` said it arrived, and keeps the day and the status it
 * had, for the way back. `since` was its last move as the form left. A status the person chose
 * after it stays, and while that is one at work, the line asks. It asks too once the posting
 * closed, which settled the application and is no move. Gives what was noted, if anything.
 * Its follow-up reminder starts on `followUpOn` when there is one.
 */
export const appliedByItself = (
  application: number,
  site: string,
  since: number,
  followUpOn?: string,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const moving = Effect.gen(function* () {
      const from = yield* statusOf(application);
      if (!isWork(from)) return undefined;
      const closed = yield* closedBeforeApplying(application);
      if (closed || (yield* lastMoveOf(application)) !== since) {
        yield* note(application, { kind: "maybeSent", site, at });
        return "maybeSent" as const;
      }
      yield* keepMove(application, "applied", at);
      yield* changeApplication(application, { status: "applied", applied_at: at });
      yield* followMove(application, "applied", followUpOn);
      yield* note(application, { kind: "applied", site, from, at });
      return "applied" as const;
    });
    return yield* sql.withTransaction(moving);
  });

/**
 * Notes that the person sent a form on `site` that may have been the application, so its line
 * offers Mark as applied. It takes the place of the line before it.
 */
export const noteMaybeSent = (application: number, site: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const noting = Effect.gen(function* () {
      const status = yield* statusOf(application);
      // One archived since may have been sent all the same, which the others for its job tell of.
      const told = status === "archived" && (yield* familyOf(application)).length > 0;
      if (isWork(status) || told) yield* note(application, { kind: "maybeSent", site, at });
    });
    yield* sql.withTransaction(noting);
  });

/**
 * Keeps the person's word that the form they may have sent did not arrive, so none of it counts as
 * sent: the agent may fill the form again, and the others for its job are held back no more.
 */
export const noteNotArrived = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      for (const run of runs.filter(({ events }) =>
        events.some(({ kind }) => kind === "maybeSent"),
      ))
        yield* rewriteEvents(run.id, (event) =>
          event.kind === "maybeSent" ? { ...event, notArrived: true } : event,
        );
      yield* noteNotApplication(application);
    });
    yield* sql.withTransaction(noting);
  });

/**
 * What the person's last word on the card of the page `address` makes of a form they send there
 * themselves. Until they answer it is the application's, and so it stays on a job board or in a
 * frame they said they fill by hand. A yes leaves it to the sites they still hold, and any other no
 * refuses it.
 */
export function wordOnPage(
  runs: readonly StoredRun[],
  address: string,
): "theirs" | "asConfirmed" | "refused" {
  const events = runs.flatMap((each) => each.events);
  const at = events.findLastIndex(
    (event) => event.kind === "site" && URL.parse(event.address)?.href === address,
  );
  const card = events[at];
  if (card?.kind !== "site") return "asConfirmed";
  // A site ask waits alone, so the first answer after it is its own.
  const answer = events.slice(at).find((event) => event.kind === "siteAnswer");
  if (answer?.kind !== "siteAnswer") return "theirs";
  if (answer.confirmed) return "asConfirmed";
  return card.board === true || card.framed === true ? "theirs" : "refused";
}
