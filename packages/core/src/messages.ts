// What the person wrote to the agent in an application's message box (docs/T3_FEATURES.md §3).
// The feed shows each one, and every later turn of the application reads them all. Claude chose
// this while the owner was away (PROGRESS, Questions 19).
import { Clock, Effect, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { addApplication, statusOf } from "./applications.ts";
import { waitsForHandBack } from "./fill.ts";
import { dueTurn, messageStarts } from "./fit.ts";
import { marker } from "./mention-marks.ts";
import type { Mention } from "./mentions.ts";
import {
  FieldsColumn,
  fromColumn,
  type PointedField,
  toColumn,
  type Written,
  writtenBy,
} from "./message-fields.ts";
import { clearOf, isPersons, MessageRead, readColumns, searchMessage } from "./message-reads.ts";
import { endedEarly, runsOf } from "./runs.ts";

export const Message = Schema.Struct({ text: Schema.String, sentAt: Schema.String });
export type Message = typeof Message.Type;

/** Runs `step` in one transaction. */
export const whole = <A, E, R>(step: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(step);
  });

/**
 * When a message of `application` is sent. One sent in the moment of a clear counts as sent just
 * after it: only the times tell a search that a queued one came before (message-reads.ts).
 */
const sentNow = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = yield* Clock.currentTimeMillis;
    const at = new Date(now).toISOString();
    const cleared = yield* sql`
      SELECT 1 FROM message_clears WHERE application_id = ${application} AND cleared_at = ${at}
    `;
    return cleared.length === 0 ? at : new Date(now + 1).toISOString();
  });

/**
 * Keeps the message the person sent about `application`, with the fields they pointed at and when
 * they sent it, and gives its id.
 */
export const keepMessage = (application: number, said: string | Written) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const at = yield* sentNow(application);
    const {
      text,
      fields,
      mentions = [],
      handed,
      by,
    }: Written = typeof said === "string" ? { text: said } : said;
    // What it mentions may have been deleted while it stood in the box.
    const names = { fields, mentions: mentions.length === 0 ? [] : mentions.map(yield* marker) };
    const sent = {
      application_id: application,
      text,
      sent_at: at,
      fields: toColumn(names),
      handed: handed ?? null,
      written_by: by ?? null,
    };
    const [kept] = yield* sql<{ id: number }>`
      INSERT INTO messages ${sql.insert(sent)}
      RETURNING id
    `;
    if (kept === undefined) return yield* Effect.die(new Error("No id for a message"));
    // The person works on it again, so it rests no more.
    yield* sql`UPDATE thread_state SET snoozed_until = NULL WHERE application_id = ${application}`;
    return kept.id;
  });

/** Whether the app kept the message the command line tool handed over as `handed`. */
export const isHandedKept = (handed: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return (yield* sql`SELECT 1 FROM messages WHERE handed = ${handed}`).length > 0;
  });

// The words a search starts from count as read by no run: no turn is told them as new, and they
// are never queued.
const STARTING_WORDS = 0;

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
      const starting = yield* keepMessage(id, words);
      yield* sql`UPDATE messages SET read_run = ${STARTING_WORDS} WHERE id = ${starting}`;
      return id;
    });
    return yield* sql.withTransaction(adding);
  });

/** A message as its row holds it, with whose words it is as `Written` has it. */
export const MessageRow = Schema.Struct({
  ...Message.fields,
  fields: FieldsColumn,
  by: Schema.NullOr(Schema.Int),
});

const ReadRow = Schema.Struct({ ...MessageRow.fields, ...MessageRead.fields });

/** The messages the person sent about `application` with how each was read, the first first. */
const readMessages = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: ReadRow,
      execute: (key) => sql`
        SELECT text, sent_at AS sentAt, fields, written_by AS by, ${readColumns(sql)} FROM messages
        WHERE application_id = ${key} AND ${isPersons(sql)} ORDER BY id
      `,
    });
    const stored = yield* findAll(application);
    return stored.map(({ fields, by, ...message }) => ({
      ...message,
      ...writtenBy(by),
      ...fromColumn(fields),
    }));
  });

/** The messages the person sent about `application`, the first first. */
export const messagesOf = (application: number) =>
  Effect.map(readMessages(application), (sent) =>
    sent.map(({ run: _run, steeredAt: _steeredAt, clear: _clear, ...message }) => message),
  );

/**
 * Each message a turn of `application` may be told, with how it was read: none the person cleared,
 * but those `reader`, the run at work, took itself.
 */
export const tellable = (application: number, reader?: number) =>
  Effect.map(readMessages(application), (sent) =>
    sent.filter(({ run, clear }) => clear === null || run === reader),
  );

/** A message whose fields the person pointed at, as a turn is told it. */
export interface PointedMessage {
  readonly words: string;
  readonly fields: readonly PointedField[];
}

/** Each message of `sent` with fields, and no part of what is told when none has any. */
function pointedIn(sent: readonly Written[]): { readonly pointed?: readonly PointedMessage[] } {
  const pointed = sent.flatMap(({ text, fields }) => (fields ? [{ words: text, fields }] : []));
  return pointed.length === 0 ? {} : { pointed };
}

/** A message with what the person mentioned in it. */
export interface MentioningMessage {
  /** Its place among the messages the turn is told, from 1, as two can have the same words. */
  readonly message: number;
  readonly words: string;
  readonly mentions: readonly Mention[];
}

/** Each message of `sent` that mentions anything, and no part of what is told when none does. */
function mentionedIn(sent: readonly Written[]): {
  readonly mentioned?: readonly MentioningMessage[];
} {
  const mentioned = sent.flatMap(({ text, mentions }, at) =>
    mentions ? [{ message: at + 1, words: text, mentions }] : [],
  );
  return mentioned.length === 0 ? {} : { mentioned };
}

/** A message the agent of another application wrote, by its place as `MentioningMessage` has it. */
export type SentOnMessage = Omit<MentioningMessage, "mentions">;

/** Each such message of `sent`, and no part of what is told when there is none. */
function sentOnIn(sent: readonly Written[]): { readonly sentOn?: readonly SentOnMessage[] } {
  const sentOn = sent.flatMap(({ text, by }, at) =>
    by === undefined ? [] : [{ message: at + 1, words: text }],
  );
  return sentOn.length === 0 ? {} : { sentOn };
}

/**
 * What the next turn of `application` reads: every message since the person's last clear
 * (message-clear.ts), the first first, and the new ones,
 * which no turn has answered yet: those still queued, and those only a stopped or failed turn
 * read, which gives no reply (PROGRESS, Questions 21 and 68), and one read after the last answering
 * run handed the tab over, as it makes the fill due again (fit.ts). A run still at work is the
 * reader's own and has answered nothing.
 */
export const toldMessages = (application: number, reader?: number) =>
  Effect.gen(function* () {
    const sent = yield* tellable(application, reader);
    const runs = yield* runsOf(application);
    const last = runs.findLast((run) => run.state !== "working" && !endedEarly(run));
    const answered = last?.id ?? 0;
    const handed = last?.events.findLast((event) => event.kind === "handoff");
    const isNew = ({ run, steeredAt }: MessageRead) => {
      if (run === null || run > answered) return true;
      return run === answered && handed !== undefined && (steeredAt ?? "") > handed.at;
    };
    return {
      messages: sent.map(({ text }) => text),
      newMessages: sent.filter(isNew).map(({ text }) => text),
      ...pointedIn(sent),
      ...mentionedIn(sent),
      ...sentOnIn(sent),
    };
  });

/** The run at work for `application`, or undefined while none is. */
export const readerOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [last] = yield* sql<{ id: number }>`
      SELECT id FROM agent_runs
      WHERE application_id = ${application} AND parent_run_id IS NULL AND state = 'working'
      ORDER BY id DESC LIMIT 1
    `;
    return last?.id;
  });

/**
 * What the turn at work for `application` reads, as `toldMessages` gives it. Its run takes the
 * queued messages in the same write, so none changes once its agent is told of it. The feed shows
 * them where the run began, so a clear since then keeps them from every turn but this one.
 */
export const takeMessages = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const taking = Effect.gen(function* () {
      const run = yield* readerOf(application);
      if (run === undefined) return yield* toldMessages(application);
      yield* sql`
        UPDATE messages SET read_run = ${run}, clear_id = ${yield* clearOf(application, run)}
        WHERE application_id = ${application} AND read_run IS NULL
      `;
      return yield* toldMessages(application, run);
    });
    // With nothing queued it only reads, so no write of another connection holds the turn up.
    if ((yield* queuedMessages(application)).length === 0)
      return yield* toldMessages(application, yield* readerOf(application));
    return yield* whole(taking);
    // No message can come between the look and the read.
  }).pipe(Effect.provideService(Scheduler.PreventSchedulerYield, true));

/**
 * The words the search `run` of `application` is told, which it takes as any turn takes its
 * messages. The words an application started from count as read already.
 */
export const takeSearchWords = (application: number, run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const taking = Effect.gen(function* () {
      const words = yield* searchMessage(application, run);
      if (words === undefined) return undefined;
      yield* sql`
        UPDATE messages SET read_run = ${run}, clear_id = ${yield* clearOf(application, run)}
        WHERE id = ${words.id} AND read_run IS NULL
      `;
      return words.text;
    });
    return yield* whole(taking);
  });

/** Queues again what `run` took, as its agent never heard its task. None of it is cleared. */
export const giveBackMessages = (run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE messages SET read_run = NULL, steered_at = NULL, steered_words = NULL,
        steered_nth = NULL, clear_id = NULL
      WHERE read_run = ${run}
    `;
  });

/** The ids of the messages of `application` no turn has taken yet, the first first. */
export const queuedMessages = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM messages WHERE application_id = ${application} AND read_run IS NULL ORDER BY id
    `;
    return rows.map(({ id }) => id);
  });

/** A message as the page names it. A number is given out again once its row is gone, a time is not. */
export interface QueuedMessage {
  readonly message: number;
  readonly sentAt: string;
}

/** Changes the words of a queued message, and says whether it still was one. */
export const editMessage = (application: number, change: QueuedMessage & { text: string }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changed = yield* sql`
      UPDATE messages SET text = ${change.text}
      WHERE id = ${change.message} AND application_id = ${application}
        AND sent_at = ${change.sentAt} AND read_run IS NULL
      RETURNING id
    `;
    return changed.length > 0;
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
export const keepMessageStarts = (application: number, said: string | Written) =>
  Effect.gen(function* () {
    const keeping = Effect.gen(function* () {
      yield* keepMessage(application, said);
      return yield* startsOnMessage(application);
    });
    return yield* whole(keeping);
  });
