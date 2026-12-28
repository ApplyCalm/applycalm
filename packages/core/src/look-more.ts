// What stands after the part of a list a press read, once ApplyCalm shows more of the list by itself
// (ARCHITECTURE §6.6).
import { Clock, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";

/**
 * Why the reading of a list ended. `more`: it had its jobs, or was cut off, and there may be more.
 * `end`: the page shows no way on. `byHand`: the way on did not work, so it takes the person's own
 * press. `taken`: the person used the page. `away`: the page went or changed. `signIn`: it asks for a
 * password. `empty`: the next page showed no job. `seen`: a look again met jobs from before.
 */
export const ListGoesOn = Schema.Literals([
  "more",
  "end",
  "byHand",
  "taken",
  "away",
  "signIn",
  "empty",
  "seen",
]);
export type ListGoesOn = typeof ListGoesOn.Type;

/** The look of `search` came to the next page of its list, which is read now. */
export const nextPage = (
  search: number,
  { address, title }: { readonly address: string; readonly title: string },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE job_looks SET page_url = ${address}, page_title = ${title},
        pages_read = pages_read + 1, page_read = 0
      WHERE search_id = ${search}
    `;
  });

/** The page the look of `search` read shows more of its list, which is read now. */
export const morePart = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE job_looks SET page_read = 0 WHERE search_id = ${search}`;
  });

/** The tab of the list is the person's again, or the list's page went, while a part of it is read. */
export const leftList = (search: number, why: ListGoesOn) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE job_looks SET goes_on = ${why} WHERE search_id = ${search} AND stage = 'reading'
    `;
  });

/**
 * The reading of the list ended, and the jobs it gave are compared next. Its page keeps how. Once it
 * was read down to jobs from before, or for the first time, those it has by now are "before" for a
 * look again. After a look again that stopped sooner the earlier ones are, or it would end there.
 */
export const endRead = (search: number, goesOn: ListGoesOn) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = new Date(yield* Clock.currentTimeMillis).toISOString();
    const isDone = goesOn === "end" || goesOn === "seen" ? 1 : 0;
    yield* sql`
      UPDATE look_pages SET goes_on = ${goesOn},
        done_at = CASE WHEN ${isDone} OR done_at IS NULL THEN ${now} ELSE done_at END
      WHERE id = (SELECT page_id FROM job_looks WHERE search_id = ${search})
    `;
    const ended = { stage: "judging", goes_on: goesOn };
    yield* sql`UPDATE job_looks SET ${sql.update(ended)} WHERE search_id = ${search}`;
  });
