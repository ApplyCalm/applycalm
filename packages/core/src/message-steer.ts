// A queued message sent into the run at work, as T3 Code steers one (docs/T3_FEATURES.md §3). It
// stays queued until its agent shows that it has the words, so the next turn tells it otherwise.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { wordsIn } from "./message-clear.ts";
import { clearOf } from "./message-reads.ts";
import { type QueuedMessage, whole } from "./messages.ts";
import { runsOf, type StoredRun } from "./runs.ts";

/** The message of `application` queued last with the words `text`, by its name. */
export const lastQueued = (application: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [last] = yield* sql<QueuedMessage>`
      SELECT id AS message, sent_at AS sentAt FROM messages
      WHERE application_id = ${application} AND text = ${text} AND read_run IS NULL
      ORDER BY id DESC LIMIT 1
    `;
    return last && { message: last.message, sentAt: last.sentAt };
  });

/** The words of a queued message that can go into a run at work. One with files or fields waits. */
export const wordsToSteer = (application: number, of: QueuedMessage) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [queued] = yield* sql<{ text: string }>`
      SELECT text FROM messages WHERE id = ${of.message} AND application_id = ${application}
        AND sent_at = ${of.sentAt} AND read_run IS NULL AND fields IS NULL
        AND NOT EXISTS (SELECT 1 FROM attachments WHERE message_id = messages.id)
    `;
    return queued?.text;
  });

/** Whether the agent of another application wrote the message, which the person sent on. */
export const isAgents = (of: QueuedMessage) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql`
      SELECT 1 FROM messages
      WHERE id = ${of.message} AND sent_at = ${of.sentAt} AND written_by IS NOT NULL
    `;
    return rows.length > 0;
  });

/** How many messages went into run `run` while it worked. */
export const steeredInto = (run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [found] = yield* sql<{ words: number }>`
      SELECT COUNT(*) AS words FROM messages WHERE read_run = ${run} AND steered_at IS NOT NULL
    `;
    return found?.words ?? 0;
  });

/** How many of those the person wrote. One more is a new word of theirs. */
export const personsWordsInto = (run: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [found] = yield* sql<{ words: number }>`
      SELECT COUNT(*) AS words FROM messages
      WHERE read_run = ${run} AND steered_at IS NOT NULL AND written_by IS NULL
    `;
    return found?.words ?? 0;
  });

/** How often the agent of run `run` of `application` has spoken by now. */
export const wordsSaid = (application: number, run: number) =>
  Effect.map(runsOf(application), (runs) => wordsIn(runs.find(({ id }) => id === run)).length);

/**
 * The words an agent has, the run it has them in, how often it had `said` something as they were
 * sent to it, and when it got them, in milliseconds.
 */
export interface Steered extends QueuedMessage {
  readonly text: string;
  readonly run: number;
  readonly said: number;
  readonly at: number;
}

/**
 * How often the agent of `run` had surely spoken before it got words at `at`. It can say so late,
 * and the clock can be set back, so the count ends at the first word of that moment or later, or
 * from before the word it follows.
 */
const wordsBefore = (run: StoredRun | undefined, at: string): number => {
  const words = wordsIn(run);
  const later = words.findIndex(
    (word, index) => word.at >= at || word.at < (words[index - 1]?.at ?? ""),
  );
  return later === -1 ? words.length : later;
};

/**
 * Keeps that the run at work read a queued message, and says whether it did. One whose words
 * changed on the way stays queued, as the agent has the old ones. An agent can say late that it
 * read them, so one it got before the person's clear is cleared too. All it had said as the words
 * were sent stands before them, whatever the clock says.
 */
export const keepSteered = (application: number, of: Steered) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(of.at).toISOString();
    const keeping = Effect.gen(function* () {
      const run = (yield* runsOf(application)).find(({ id }) => id === of.run);
      const words = Math.max(of.said, wordsBefore(run, at));
      const nth = (yield* steeredInto(of.run)) + 1;
      const read = yield* sql`
        UPDATE messages SET read_run = ${of.run}, steered_at = ${at},
          steered_words = ${words}, steered_nth = ${nth},
          clear_id = ${yield* clearOf(application, of.run, at)}
        WHERE id = ${of.message} AND application_id = ${application} AND sent_at = ${of.sentAt}
          AND text = ${of.text} AND read_run IS NULL
        RETURNING id
      `;
      return read.length > 0;
    });
    return yield* whole(keeping);
  });
