// The agent the person picked for one application in the Workspace's message box (T3_FEATURES
// row 68): the Codex account, model, effort and speed its next turns start with.
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { statusOf } from "./applications.ts";

/**
 * A pick, kept whole. A null account is the person's own Codex; a null model, effort or speed is
 * Codex's own for that account.
 */
const codexFields = {
  account: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  effort: Schema.NullOr(Schema.String),
  serviceTier: Schema.NullOr(Schema.String),
};
export const AgentChoice = Schema.Struct({
  ...codexFields,
  piModel: Schema.optionalKey(Schema.String),
  openCodeModel: Schema.optionalKey(Schema.String),
  /** The provider with its own command line tool and the model, such as `claude/opus`. */
  cliModel: Schema.optionalKey(Schema.String),
});
export type AgentChoice = typeof AgentChoice.Type;

/** A pick as its row holds it. */
export const StoredChoice = Schema.Struct({
  ...codexFields,
  piModel: Schema.NullOr(Schema.String),
  openCodeModel: Schema.NullOr(Schema.String),
  cliModel: Schema.NullOr(Schema.String),
});

/** The pick a row holds, with the model of its one provider. */
export function choiceOfRow(row: typeof StoredChoice.Type): AgentChoice {
  const { piModel, openCodeModel, cliModel, ...rest } = row;
  if (cliModel !== null) return { ...rest, cliModel };
  if (piModel !== null) return { ...rest, piModel };
  return openCodeModel === null ? rest : { ...rest, openCodeModel };
}

/** The pick for application `application`, or undefined while it follows Settings. */
export const agentChoiceOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: StoredChoice,
      execute: (key) => sql`
        SELECT account_id AS account, model, effort, service_tier AS serviceTier, opencode_model AS openCodeModel, pi_model AS piModel, cli_model AS cliModel
        FROM agent_choices WHERE application_id = ${key}
      `,
    });
    const row = Option.getOrUndefined(yield* find(application));
    return row && choiceOfRow(row);
  });

/** Keeps `choice` for application `application`, in place of any pick before it. */
export const chooseAgent = (application: number, choice: AgentChoice) =>
  Effect.gen(function* () {
    yield* statusOf(application);
    const sql = yield* SqlClient.SqlClient;
    const { account, model, effort, serviceTier } = choice;
    yield* sql`
      INSERT INTO agent_choices (application_id, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model)
      VALUES (${application}, ${account}, ${model}, ${effort}, ${serviceTier}, ${choice.openCodeModel ?? null}, ${choice.piModel ?? null}, ${choice.cliModel ?? null})
      ON CONFLICT(application_id) DO UPDATE SET
        account_id = excluded.account_id,
        model = excluded.model,
        effort = excluded.effort,
        service_tier = excluded.service_tier,
        opencode_model = excluded.opencode_model,
        pi_model = excluded.pi_model,
        cli_model = excluded.cli_model
    `;
  });

/**
 * Keeps `choice` for each application that has a run or waits in the line and has no pick, so a new
 * agent in Settings takes none of them along. A place in the line can name the agent the person sent
 * the job to, which then stands in for `choice`.
 */
export const keepForFollowers = (choice: AgentChoice) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { account, model, effort, serviceTier } = choice;
    const inLine = sql`
      INSERT INTO agent_choices (application_id, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model)
      SELECT application_id, asked_json ->> '$.chosen.account', asked_json ->> '$.chosen.model', asked_json ->> '$.chosen.effort', asked_json ->> '$.chosen.serviceTier', asked_json ->> '$.chosen.openCodeModel', asked_json ->> '$.chosen.piModel', asked_json ->> '$.chosen.cliModel'
      FROM waiting_line
      WHERE json_type(asked_json, '$.chosen') = 'object' AND application_id NOT IN (SELECT application_id FROM agent_choices)
    `;
    const others = sql`
      INSERT INTO agent_choices (application_id, account_id, model, effort, service_tier, opencode_model, pi_model, cli_model)
      SELECT id, ${account}, ${model}, ${effort}, ${serviceTier}, ${choice.openCodeModel ?? null}, ${choice.piModel ?? null}, ${choice.cliModel ?? null}
      FROM applications
      WHERE id NOT IN (SELECT application_id FROM agent_choices)
        AND (id IN (SELECT application_id FROM agent_runs) OR id IN (SELECT application_id FROM waiting_line))
    `;
    yield* sql.withTransaction(Effect.andThen(inLine, others));
  });

/** Runs `adding`, which makes an application, and keeps `choice` for what it made, or neither. */
export const addedWith = <E, R>(choice: AgentChoice, adding: Effect.Effect<number, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const added = Effect.tap(adding, (application) => chooseAgent(application, choice));
    return yield* sql.withTransaction(added);
  });

/** A part of a pick. The parts it leaves out keep their value. */
export type AgentChange = Partial<AgentChoice>;

/**
 * Keeps `change` on top of application `application`'s pick, which `base` reads, or reads as the
 * agent it follows while there is none. The pick is read and written in one transaction, and
 * answered whole.
 */
export const changeAgent = (
  application: number,
  change: AgentChange,
  base: (stored: AgentChoice | undefined) => AgentChoice,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const changing = Effect.gen(function* () {
      const before = base(yield* agentChoiceOf(application));
      const next = { ...before, ...change };
      yield* chooseAgent(application, next);
      return next;
    });
    return yield* sql.withTransaction(changing);
  });
