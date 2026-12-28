// Looking again at the lists of a search, on the person's press (ARCHITECTURE §6.6): which pages that
// opens, what kept one from being read, and which jobs the person has not seen yet.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { addressesBy } from "./found-jobs.ts";
import { forgetAsked } from "./job-looks.ts";
import type { ListGoesOn } from "./look-more.ts";
import type { PageTrouble } from "./look-kinds.ts";
import { pagesOf } from "./look-pages.ts";

const momentNow = Effect.map(Clock.currentTimeMillis, (now) => new Date(now).toISOString());

/** The pages of a search that were read before, in the order they came to it. */
export const pagesAgain = (search: number) =>
  Effect.map(pagesOf(search), (pages) =>
    pages.filter(({ readAt }) => readAt !== null).toSorted((one, other) => one.id - other.id),
  );

/** Notes why the page `row` of `search` could not be looked at again, until it is read. */
export const noteTrouble = (search: number, row: number, trouble: PageTrouble) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noted = { trouble, sign_in: 0, noted_at: yield* momentNow };
    yield* sql`
      UPDATE look_pages SET ${sql.update(noted)} WHERE id = ${row} AND search_id = ${search}
    `;
  });

/**
 * Notes that the page `row` of `search` led to `address`, whose site needs the person's yes, so the
 * list names that site and the next look asks for its yes before it opens anything.
 */
export const noteLed = (search: number, row: number, address: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE look_pages SET led_to = ${address} WHERE id = ${row} AND search_id = ${search}
    `;
  });

/**
 * The addresses of the jobs that are from before for the list of page `row`: those the search had
 * once that list was last read down to them. A later look that stopped early left the rest unread.
 * For a list no look did that with yet, they are those the search had at `from`, as the person
 * pressed. What the press found on the pages before this one is new here too.
 */
export const beforeOn = (search: number, row: number, from: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Schema.Struct({ doneAt: Schema.NullOr(Schema.String) }),
      execute: (id) => sql`SELECT done_at AS doneAt FROM look_pages WHERE id = ${id}`,
    });
    const [page] = yield* find(row);
    return yield* addressesBy(search, page?.doneAt ?? from);
  });

/** A look again comes to its page number `at`, which opens now. */
export const nextAgain = (search: number, at: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const next = { stage: "reading", again_at: at, goes_on: null };
    yield* sql`UPDATE job_looks SET ${sql.update(next)} WHERE search_id = ${search}`;
  });

/** The person took the browser while the next page of a look again opened, so that ends there. */
export const leavesAgain = (search: number, why: ListGoesOn) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE job_looks SET goes_on = ${why} WHERE search_id = ${search}`;
  });

interface NoneRead {
  /** When the person pressed for it. */
  readonly from: string;
  /** How many pages it had. */
  readonly of: number;
  /** Whether jobs of followed employers join the list now, so those are the new ones there. */
  readonly joins?: boolean;
}

/** A look again could read none of its pages, and ended. */
export const noneRead = (search: number, { from, of, joins = false }: NoneRead) =>
  Effect.gen(function* () {
    yield* forgetAsked;
    const sql = yield* SqlClient.SqlClient;
    if (joins) yield* sql`UPDATE job_looks SET new_since = seen_at WHERE search_id = ${search}`;
    const ended = {
      stage: "done",
      searched: 0,
      problem: null,
      resets_at: null,
      ended_at: yield* momentNow,
      found: 0,
      compared: null,
      goes_on: null,
      again_at: of,
      again_of: of,
      again_from: from,
    };
    yield* sql`UPDATE job_looks SET ${sql.update(ended)} WHERE search_id = ${search}`;
  });

/**
 * Counts every job of the list as seen by the person, who has it in view, and answers whether one
 * of them was not. The list they saw is that of the look which ended at `ended`. While another one is
 * at work, or once it ended meanwhile, what it finds is still to come. The marks of those new since
 * the last look stay until the next one.
 */
export const seeList = (search: number, ended: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const fresh = yield* sql`
      SELECT 1 FROM found_jobs j JOIN job_looks l ON l.search_id = j.search_id
      WHERE l.search_id = ${search} AND l.ended_at = ${ended}
        AND j.found_at > COALESCE(l.seen_at, '') LIMIT 1
    `;
    const seen_at = yield* momentNow;
    yield* sql`
      UPDATE job_looks SET ${sql.update({ seen_at })}
      WHERE search_id = ${search} AND ended_at = ${ended}
    `;
    return fresh.length > 0;
  });
