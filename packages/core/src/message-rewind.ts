// The person's "Edit from here" on a message of theirs (docs/T3_FEATURES.md §3), as T3 Code rewinds
// a thread to before a message. It is a clear with a start (message-clear.ts): no later turn is told
// the message or what was said after it. The form on the site can't go back, so whatever the runs
// keep stays: a confirmed site, an answer, a CV, a form.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { statusOf } from "./applications.ts";
import { canWait } from "./attention.ts";
import { wordsIn } from "./message-clear.ts";
import { SET_ASIDE } from "./message-reads.ts";
import { type QueuedMessage, readerOf, whole } from "./messages.ts";
import { questionWaits } from "./page-waits.ts";
import { runsOf, type StoredRun, waitingAsk } from "./runs.ts";

/**
 * Whether a turn works on `application`, or a site or a question waits for the person's answer. Out
 * of work, or once the posting closed, nobody is asked about a site.
 */
const busy = (application: number, runs: readonly StoredRun[]) =>
  Effect.gen(function* () {
    if ((yield* readerOf(application)) !== undefined || questionWaits(runs)) return true;
    if (!(yield* canWait(application))) return false;
    return (yield* waitingAsk(application)) !== undefined;
  });

/**
 * Keeps the person's message `of` about `application`, and all that was said after it, from every
 * later turn, and says whether it did. Only a message of theirs that a turn read, and no clear took,
 * can be edited from. One that is still queued stands after it in the feed, so it goes too.
 */
export const rewindTo = (application: number, of: QueuedMessage) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rewinding = Effect.gen(function* () {
      yield* statusOf(application);
      const runs = yield* runsOf(application);
      if (yield* busy(application, runs)) return false;
      const [from] = yield* sql<{ run: number; nth: number; words: number }>`
        SELECT read_run AS run, COALESCE(steered_nth, 0) AS nth, COALESCE(steered_words, 0) AS words
        FROM messages
        WHERE id = ${of.message} AND application_id = ${application}
          AND sent_at = ${of.sentAt} AND read_run >= 0 AND clear_id IS NULL AND written_by IS NULL
      `;
      if (from === undefined) return false;
      const last = runs.at(-1);
      const [rewind] = yield* sql<{ id: number }>`
        INSERT INTO message_clears ${sql.insert({
          application_id: application,
          cleared_at: new Date(yield* Clock.currentTimeMillis).toISOString(),
          last_run: last?.id ?? 0,
          agent_words: wordsIn(last).length,
          from_run: from.run,
          from_words: from.words,
        })} RETURNING id
      `;
      // The one order of messages, which the feed has too (live-messages.ts): by run, by how often
      // its agent had spoken, by its turn among those sent into it, and then as sent.
      yield* sql`
        UPDATE messages SET clear_id = ${rewind?.id ?? null}, read_run = COALESCE(read_run, ${SET_ASIDE})
        WHERE application_id = ${application} AND clear_id IS NULL AND (
          read_run IS NULL
          OR (read_run, COALESCE(steered_words, 0), COALESCE(steered_nth, 0), id)
            >= (${from.run}, ${from.words}, ${from.nth}, ${of.message})
        )
      `;
      return true;
    });
    return yield* whole(rewinding);
  });
