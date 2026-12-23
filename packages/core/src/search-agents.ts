// The agent a job search's new applications start with, as a T3 Code project's default model
// (T3_FEATURES §8). An application takes a copy as it starts, so a later pick leaves it alone.
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { type AgentChange, type AgentChoice, choiceOfRow, StoredChoice } from "./agent-choices.ts";
import { ensureSearch } from "./searches.ts";

/** Each search's own agent, by the search's id. A search that follows Settings is not in it. */
export const searchAgents = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const all = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ ...StoredChoice.fields, search: Schema.Int }),
    execute: () => sql`
      SELECT search_id AS search, account_id AS account, model, effort, service_tier AS serviceTier, opencode_model AS openCodeModel, pi_model AS piModel, cli_model AS cliModel
      FROM search_agents
    `,
  });
  return new Map((yield* all()).map(({ search, ...row }) => [search, choiceOfRow(row)] as const));
});

/**
 * Keeps `change` on top of the agent of search `id`, which `base` reads, or reads as the agent it
 * follows while there is none.
 */
export const changeSearchAgent = (
  id: number,
  change: AgentChange,
  base: (stored: AgentChoice | undefined) => AgentChoice,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changing = Effect.gen(function* () {
      yield* ensureSearch(id);
      const next = { ...base((yield* searchAgents).get(id)), ...change };
      yield* sql`DELETE FROM search_agents WHERE search_id = ${id}`;
      yield* sql`
        INSERT INTO search_agents (search_id, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model)
        VALUES (${id}, ${next.account}, ${next.model}, ${next.effort}, ${next.serviceTier}, ${next.openCodeModel ?? null}, ${next.piModel ?? null}, ${next.cliModel ?? null})
      `;
    });
    yield* sql.withTransaction(changing);
  });

/** Drops the search's own agent, so its new applications start with Settings' again. */
export const followSettings = (id: number) =>
  Effect.gen(function* () {
    yield* ensureSearch(id);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM search_agents WHERE search_id = ${id}`;
  });
