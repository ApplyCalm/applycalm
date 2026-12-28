// Saved searches: named groups that hold applications, as T3 Code's projects hold threads
// (T3_FEATURES §1). `searchApplications` in threads.ts is the search box, another thing.
import { Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { keepRefused } from "./job-standing.ts";
import { ensureApplication } from "./threads.ts";

export class SearchNotFound extends Data.TaggedError("SearchNotFound")<{ readonly id: number }> {
  override get message(): string {
    return `Search ${this.id} is not in the workspace.`;
  }
}

const StoredSearch = Schema.Struct({ id: Schema.Int, name: Schema.String });
export type StoredSearch = typeof StoredSearch.Type;

/** Every search, in the person's order. */
export const listSearches = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: StoredSearch,
    execute: () => sql`SELECT id, name FROM saved_searches ORDER BY position, id`,
  });
  return yield* list();
});

export const ensureSearch = (id: number) =>
  Effect.gen(function* () {
    if (!(yield* listSearches).some((search) => search.id === id))
      yield* new SearchNotFound({ id });
  });

/** Saves a search after the others, and answers with its id. */
export const addSearch = (name: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const add = SqlSchema.findOne({
      Request: Schema.String,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (value) => sql`
        INSERT INTO saved_searches (name, position)
        VALUES (${value}, (SELECT COALESCE(MAX(position), 0) + 1 FROM saved_searches))
        RETURNING id
      `,
    });
    return (yield* add(name)).id;
  });

export const renameSearch = (id: number, name: string) =>
  Effect.gen(function* () {
    yield* ensureSearch(id);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE saved_searches SET name = ${name} WHERE id = ${id}`;
  });

/** Moves search `id` to just before search `before`, or after every other when that is null. */
export const moveSearch = (id: number, before: number | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const moving = Effect.gen(function* () {
      yield* ensureSearch(id);
      if (before !== null) yield* ensureSearch(before);
      if (before === id) return;
      const order = (yield* listSearches).map((search) => search.id).filter((each) => each !== id);
      order.splice(before === null ? order.length : order.indexOf(before), 0, id);
      for (const [at, each] of order.entries())
        yield* sql`UPDATE saved_searches SET position = ${at + 1} WHERE id = ${each}`;
    });
    yield* sql.withTransaction(moving);
  });

/**
 * Runs `adding`, which makes an application, and puts what it made in the search, or neither. The
 * application starts with a copy of the search's own agent, if the search has one, in place of one that `adding`
 * kept for it.
 */
export const addedTo = <E, R>(searchId: number | null, adding: Effect.Effect<number, E, R>) =>
  Effect.gen(function* () {
    if (searchId === null) return yield* adding;
    const sql = yield* SqlClient.SqlClient;
    const added = Effect.gen(function* () {
      const application = yield* adding;
      yield* putInSearch(application, searchId);
      yield* sql`
        INSERT OR REPLACE INTO agent_choices (application_id, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model)
        SELECT ${application}, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model
        FROM search_agents WHERE search_id = ${searchId}
      `;
      return application;
    });
    return yield* sql.withTransaction(added);
  });

/** Removes a search with the jobs found for it. Its applications stay, in no search. */
export const removeSearch = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const removing = Effect.gen(function* () {
      yield* ensureSearch(id);
      yield* keepRefused(id);
      yield* sql`UPDATE thread_state SET search_id = NULL WHERE search_id = ${id}`;
      yield* sql`DELETE FROM search_agents WHERE search_id = ${id}`;
      yield* sql`DELETE FROM job_places WHERE search_id = ${id}`;
      yield* sql`DELETE FROM found_jobs WHERE search_id = ${id}`;
      yield* sql`DELETE FROM look_pages WHERE search_id = ${id}`;
      yield* sql`DELETE FROM job_looks WHERE search_id = ${id}`;
      yield* sql`DELETE FROM saved_searches WHERE id = ${id}`;
    });
    yield* sql.withTransaction(removing);
  });

/** Puts an application in a search, out of any other, or in none when `searchId` is null. */
export const putInSearch = (applicationId: number, searchId: number | null) =>
  Effect.gen(function* () {
    yield* ensureApplication(applicationId);
    if (searchId !== null) yield* ensureSearch(searchId);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO thread_state (application_id, search_id)
      VALUES (${applicationId}, ${searchId})
      ON CONFLICT(application_id) DO UPDATE SET search_id = excluded.search_id
    `;
  });
