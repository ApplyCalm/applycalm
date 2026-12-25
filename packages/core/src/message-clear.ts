// The person's /clear in an application's message box (docs/T3_FEATURES.md §3). Every turn starts
// a new session of its agent and is told the person's messages again, so a fresh session is one
// told none from before. What the runs keep, as a confirmed site, an answer or a held form, stays.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { statusOf } from "./applications.ts";
import { tellable, whole } from "./messages.ts";
import { runsOf, type StoredRun } from "./runs.ts";

/** A place among the agent's words: a run, or 0, and how often its agent had spoken there. */
interface Place {
  readonly run: number;
  readonly words: number;
}

/**
 * Each time the person cleared the words of `application`, the first first: when, and the last run
 * by then with how often its agent had spoken. One made by "Edit from here" (message-rewind.ts) took
 * only what stands `from` a place on.
 */
export const clearsOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<
      Place & { id: number; at: string; fromRun: number | null; fromWords: number | null }
    >`
      SELECT id, cleared_at AS at, last_run AS run, agent_words AS words,
        from_run AS fromRun, from_words AS fromWords
      FROM message_clears WHERE application_id = ${application} ORDER BY id
    `;
    return rows.map(({ id, at, run, words, fromRun, fromWords }) => ({
      id,
      at,
      run,
      words,
      ...(fromRun === null ? {} : { from: { run: fromRun, words: fromWords ?? 0 } }),
    }));
  });

/** What the agent of `run` wrote, the first first. */
export const wordsIn = (run: Pick<StoredRun, "events"> | undefined) =>
  (run?.events ?? []).flatMap((event) => (event.kind === "agent" ? [event] : []));

/** The runs of an application, or what of each run's events counts, from the first on. */
export type RunWords = readonly Pick<StoredRun, "id" | "events">[];

/** Whether the agent's word `at` its run stands before `place`. */
const isBefore = (at: Place, place: Place): boolean =>
  at.run < place.run || (at.run === place.run && at.words < place.words);

/**
 * What the agent wrote about `application` that no clear took, the first first, `within` its runs.
 * That leaves out no word before one it keeps, as a clear holds by their count.
 */
export const agentWords = (
  application: number,
  within: (runs: RunWords) => RunWords = (runs) => runs,
) =>
  Effect.gen(function* () {
    const clears = yield* clearsOf(application);
    const taken = (at: Place) =>
      clears.some(({ from, ...to }) => isBefore(at, to) && !(from && isBefore(at, from)));
    return within(yield* runsOf(application)).flatMap((run) =>
      wordsIn(run).filter((_, words) => !taken({ run: run.id, words })),
    );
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
