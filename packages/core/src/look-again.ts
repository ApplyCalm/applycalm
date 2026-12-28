// Looking again at the lists of a search, on the person's press (ARCHITECTURE §6.6): which pages that
// opens, what kept one from being read, and which jobs the person has not seen yet.
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { pagesOf, type PageTrouble } from "./look-pages.ts";

/** The pages of a search that were read before, in the order they came to it. */
export const pagesAgain = (search: number) =>
  Effect.map(pagesOf(search), (pages) =>
    pages.filter(({ readAt }) => readAt !== null).toSorted((one, other) => one.id - other.id),
  );

/** Notes why the page `row` of `search` could not be looked at again, until it is read. */
export const noteTrouble = (search: number, row: number, trouble: PageTrouble) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE look_pages SET ${sql.update({ trouble })} WHERE id = ${row} AND search_id = ${search}
    `;
  });

/** A look again comes to its page number `at`, which opens now. */
export const nextAgain = (search: number, at: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const next = { stage: "reading", again_at: at, goes_on: null };
    yield* sql`UPDATE job_looks SET ${sql.update(next)} WHERE search_id = ${search}`;
  });

/**
 * Counts every job of the list as seen by the person, who has it in view, and answers whether one
 * of them was not. The marks of those new since the last look stay until the next one.
 */
export const seeList = (search: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const fresh = yield* sql`
      SELECT 1 FROM found_jobs j JOIN job_looks l ON l.search_id = j.search_id
      WHERE l.search_id = ${search} AND j.found_at > COALESCE(l.seen_at, '') LIMIT 1
    `;
    const seen_at = new Date(yield* Clock.currentTimeMillis).toISOString();
    yield* sql`UPDATE job_looks SET ${sql.update({ seen_at })} WHERE search_id = ${search}`;
    return fresh.length > 0;
  });
