// The list that takes the new jobs of the employers a person follows (ARCHITECTURE §6.6). It is a
// look as any other, but its jobs come from the employers' public lists, so they stand in it before
// an AI saw them.
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { keepJobs, type ReadJob } from "./found-jobs.ts";
import { Filter } from "./job-groups.ts";
import { addLook, forgetAsked } from "./job-looks.ts";

const IdRow = Schema.Struct({ id: Schema.Int });

/** The look that holds jobs of followed employers, or undefined before there is one. */
export const followedLook = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const find = SqlSchema.findAll({
    Request: Schema.Void,
    Result: IdRow,
    execute: () => sql`SELECT search_id AS id FROM job_looks WHERE follows = 1 ORDER BY search_id`,
  });
  return (yield* find()).at(0)?.id;
});

/** The look that holds them, made with `name` and what the person looks for where there is none. */
export const ensureFollowedLook = (name: string, wishes: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const adding = Effect.gen(function* () {
      const known = yield* followedLook;
      if (known !== undefined) return known;
      const search = yield* addLook(name, wishes);
      yield* sql`UPDATE job_looks SET follows = 1 WHERE search_id = ${search}`;
      return search;
    });
    return yield* sql.withTransaction(adding);
  });

/**
 * Keeps `jobs` in the look of `search`, whose comparison begins, and answers how many of them it did
 * not have. What it knew of the page read last is that page's, and says nothing of these.
 */
export const beginFollowed = (search: number, jobs: readonly ReadJob[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const beginning = Effect.gen(function* () {
      yield* forgetAsked;
      yield* sql`UPDATE job_looks SET new_since = seen_at WHERE search_id = ${search}`;
      const found = yield* keepJobs(search, jobs);
      const begun = {
        stage: "judging",
        searched: 0,
        problem: null,
        resets_at: null,
        looked_at: new Date(yield* Clock.currentTimeMillis).toISOString(),
        ended_at: null,
        found,
        compared: null,
        again_at: null,
        again_of: null,
        again_from: null,
        goes_on: null,
        total: null,
        unlinked: 0,
        on_page: 0,
        left_on_page: 0,
      };
      yield* sql`UPDATE job_looks SET ${sql.update(begun)} WHERE search_id = ${search}`;
      return found;
    });
    return yield* sql.withTransaction(beginning);
  });

/** Counts `more` new jobs with those the pages of a look again gave. */
export const countMore = (search: number, more: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE job_looks SET found = found + ${more} WHERE search_id = ${search}`;
  });

const Filters = Schema.Struct({ filters: Schema.fromJsonString(Schema.Array(Filter)) });

/**
 * Keeps what the reading turn made of jobs the look has: its pay, whether each has what the person
 * looks for, and its facts. Asks at most `most` new questions about them, and answers how many it asked.
 */
export const keepFacts = (
  search: number,
  {
    jobs,
    questions,
    most,
  }: {
    readonly jobs: readonly Pick<ReadJob, "address" | "pay" | "wishes" | "facts">[];
    readonly questions: readonly string[];
    readonly most: number;
  },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Filters,
      execute: (id) => sql`SELECT filters_json AS filters FROM job_looks WHERE search_id = ${id}`,
    });
    const keeping = Effect.gen(function* () {
      for (const { address, pay, wishes, facts } of jobs) {
        const [wishes_json, facts_json] = [wishes, facts].map((part) => JSON.stringify(part));
        const said = { pay, wishes_json, facts_json };
        yield* sql`
          UPDATE found_jobs SET ${sql.update(said)}
          WHERE search_id = ${search} AND address = ${address}
        `;
      }
      const { filters } = yield* find(search);
      const met = new Set(filters.map(({ label }) => label));
      const asks = [...new Set(questions)].filter((label) => !met.has(label)).slice(0, most);
      const now = [...filters, ...asks.map((label): Filter => ({ label, keep: "ask" }))];
      yield* sql`
        UPDATE job_looks SET filters_json = ${JSON.stringify(now)} WHERE search_id = ${search}
      `;
      return asks.length;
    });
    return yield* sql.withTransaction(keeping);
  });

const RowAt = Schema.Struct({ search: Schema.Int, job: Schema.Int, address: Schema.String });

/** Every address a job of any list was met at. */
export const everyAddress = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: RowAt,
    execute: () => sql`
      SELECT search_id AS search, id AS job, address FROM found_jobs
      UNION ALL SELECT search_id, job_id, address FROM job_places
    `,
  });
  return yield* list();
});
