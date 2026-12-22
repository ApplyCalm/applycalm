// What the person wrote to the agent in an application's message box (docs/T3_FEATURES.md §3).
// The feed shows each one, and every later turn of the application reads them all. Claude chose
// this while the owner was away (PROGRESS, Questions 19).
import { Clock, Effect, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { addApplication, statusOf } from "./applications.ts";
import { waitsForHandBack } from "./fill.ts";
import { dueTurn, messageStarts } from "./fit.ts";
import { endedEarly, runsOf } from "./runs.ts";

export const Message = Schema.Struct({ text: Schema.String, sentAt: Schema.String });
export type Message = typeof Message.Type;

/** Keeps the message the person sent about `application`, with when they sent it, and gives its id. */
export const keepMessage = (application: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const [kept] = yield* sql<{ id: number }>`
      INSERT INTO messages ${sql.insert({ application_id: application, text, sent_at: at })}
      RETURNING id
    `;
    if (kept === undefined) return yield* Effect.die(new Error("No id for a message"));
    // The person works on it again, so it rests no more.
    yield* sql`UPDATE thread_state SET snoozed_until = NULL WHERE application_id = ${application}`;
    return kept.id;
  });

/**
 * Adds an application the person named in `words`, with no link yet, and keeps the words as its
 * first message, both or neither (ARCHITECTURE §5, step 1).
 */
export const startFromWords = (words: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const named = { company: null, roleTitle: null, location: null, sourceUrl: null };
    const adding = Effect.gen(function* () {
      const id = yield* addApplication({ ...named, status: "in_progress" });
      yield* keepMessage(id, words);
      return id;
    });
    return yield* sql.withTransaction(adding);
  });

/** The messages the person sent about `application`, the first first. */
export const messagesOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Message,
      execute: (key) => sql`
        SELECT text, sent_at AS sentAt FROM messages WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
  });

/**
 * What the next turn of `application` reads: every message, the first first, and the new ones,
 * sent since its latest turn that did not end early started, which no turn has answered yet: a
 * stopped or failed turn gives no reply (PROGRESS, Questions 21 and 68). A turn reads them once
 * its run is at work, so a run still at work is the reader's own and counts as no turn. A
 * search reads the starting words alone (ARCHITECTURE §5), so the runs up to the one that found
 * the page count as no turn, and after them every message but the starting words is new.
 */
export const toldMessages = (application: number) =>
  Effect.gen(function* () {
    const sent = yield* messagesOf(application);
    const runs = yield* runsOf(application);
    const found = runs.findLastIndex((run) =>
      run.events.some((event) => event.kind === "step" && event.step === "foundJob"),
    );
    const answered = (run: (typeof runs)[number]) => run.state !== "working" && !endedEarly(run);
    const since = runs.slice(found + 1).findLast(answered)?.startedAt ?? null;
    const words = found < 0 ? 0 : 1;
    const isNew = ({ sentAt }: Message, index: number) =>
      since === null ? index >= words : sentAt > since;
    return {
      messages: sent.map(({ text }) => text),
      newMessages: sent.filter(isNew).map(({ text }) => text),
    };
  });

/**
 * Whether a message the person sends starts the turn `application` is due. A search starts only
 * when the application never began one, as after a quit before its first: nothing else could
 * start it, since Try again shows on a run that ended. A job link's turn that gave the tab to the
 * person, as at a sign-in, waits for their Hand back, as a fill does.
 */
export const startsOnMessage = (application: number) =>
  Effect.gen(function* () {
    const turn = yield* dueTurn(application);
    if (turn === "job" && (yield* waitsForHandBack(application))) return false;
    if (turn !== "search") return messageStarts(turn);
    return (yield* runsOf(application)).length === 0;
  });

/**
 * Keeps the person's message and says whether it starts the turn `application` is due, in one
 * transaction: when either fails, no message is kept, so the box can give the words back unsent.
 */
export const keepMessageStarts = (application: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const keeping = Effect.gen(function* () {
      yield* keepMessage(application, text);
      return yield* startsOnMessage(application);
    });
    // No other fiber runs from its start to its end, as one let in could write on another
    // connection while this one holds the store (keepPictures).
    return yield* sql
      .withTransaction(keeping)
      .pipe(Effect.provideService(Scheduler.PreventSchedulerYield, true));
  });
