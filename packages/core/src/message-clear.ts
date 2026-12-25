// The person's /clear in an application's message box (docs/T3_FEATURES.md §3). Every turn starts
// a new session of its agent and is told the person's messages again, so a fresh session is one
// told none from before. What the runs keep, as a confirmed site, an answer or a held form, stays.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { statusOf } from "./applications.ts";
import { tellable, whole } from "./messages.ts";
import { runsOf, type StoredRun } from "./runs.ts";

/**
 * Each time the person cleared the words of `application`, the first first: when, the last run by
 * then, or 0, and how often that run's agent had spoken.
 */
export const clearsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql<{ id: number; at: string; run: number; words: number }>`
      SELECT id, cleared_at AS at, last_run AS run, agent_words AS words
      FROM message_clears WHERE application_id = ${application} ORDER BY id
    `;
  });

const wordsIn = (run: Pick<StoredRun, "events"> | undefined) =>
  (run?.events ?? []).flatMap((event) => (event.kind === "agent" ? [event] : []));

/** The runs of an application, or what of each run's events counts, from the first on. */
export type RunWords = readonly Pick<StoredRun, "id" | "events">[];

/**
 * What the agent wrote about `application` since the person's last clear, the first first, `within`
 * its runs. That leaves out no word before one it keeps, as a clear holds by their count.
 */
export const agentWords = (
  application: number,
  within: (runs: RunWords) => RunWords = (runs) => runs,
) =>
  Effect.gen(function* () {
    const last = (yield* clearsOf(application)).at(-1) ?? { run: 0, words: 0 };
    return within(yield* runsOf(application)).flatMap((run) => {
      if (run.id < last.run) return [];
      return wordsIn(run).slice(run.id === last.run ? last.words : 0);
    });
  });

/** Whether anything was said about `application` since the last clear. A queued message was not. */
export const canClear = (application: number) =>
  Effect.gen(function* () {
    const read = (yield* tellable(application)).some(({ run }) => run !== null);
    return read || (yield* agentWords(application)).length > 0;
  });

/**
 * Keeps what was said about `application` so far from every later turn, and says whether there was
 * anything. The feed shows it all, with a line where it was cleared. A message a run says later it
 * had read by now is cleared as it says so (message-reads.ts).
 */
export const clearWords = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const clearing = Effect.gen(function* () {
      yield* statusOf(application);
      if (!(yield* canClear(application))) return false;
      const at = new Date(yield* Clock.currentTimeMillis).toISOString();
      const last = (yield* runsOf(application)).at(-1);
      const place = { last_run: last?.id ?? 0, agent_words: wordsIn(last).length };
      const clear = { application_id: application, cleared_at: at, ...place };
      yield* sql`INSERT INTO message_clears ${sql.insert(clear)}`;
      yield* sql`
        UPDATE messages
        SET clear_id = (SELECT MAX(id) FROM message_clears WHERE application_id = ${application})
        WHERE application_id = ${application} AND read_run IS NOT NULL AND clear_id IS NULL
      `;
      return true;
    });
    return yield* whole(clearing);
  });
