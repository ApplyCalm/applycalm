// The side chat of an application (ARCHITECTURE §3.7): what the person asked beside its work, and
// what they were answered. It is no message, run or question of the application, so nothing the
// person writes here steers its agent, answers its form or counts as a yes.
import { Clock, Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationNotFound } from "./applications.ts";
import { HelperFailure } from "./helper-events.ts";
import { AgentKept, type AgentUsed } from "./run-events.ts";

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/** The side chat's last question still waits for its answer. */
export class SideChatBusy extends Data.TaggedError("SideChatBusy")<{ readonly id: number }> {}

/**
 * Why a question got no answer: what stops a helper, the person took back the site its agent has or
 * would get the details of, or its Codex sends to a provider the person has to agree to first.
 */
export const SideFailure = Schema.Literals([
  ...HelperFailure.literals,
  "siteTakenBack",
  "providerUnconfirmed",
]);
export type SideFailure = typeof SideFailure.Type;

/** How a question stands. `appClosed` is one the app closed on, and `stopped` the person's Stop. */
export const SideState = Schema.Literals(["working", "answered", "failed", "stopped", "appClosed"]);

const SideQuestion = Schema.Struct({
  id: Schema.Int,
  question: Schema.String,
  agent: Schema.fromJsonString(AgentKept),
  state: SideState,
  why: Schema.NullOr(SideFailure),
  answer: Schema.NullOr(Schema.String),
  /** Its agent was told what only a confirmed site gives, so its answer may repeat that. */
  onSite: Schema.BooleanFromBit,
  askedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
});
export type SideQuestion = typeof SideQuestion.Type;

/** Every question of `application`'s side chat, the first first. */
export const sideChatOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: SideQuestion,
      execute: (key) => sql`
        SELECT id, question, agent_json AS agent, state, why, answer,
          on_site AS onSite, asked_at AS askedAt, ended_at AS endedAt
        FROM side_questions WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
  });

/** Keeps `question`, which `agent` works on, and answers with its id. One is at work at a time. */
export const askInSideChat = (
  application: number,
  { question, agent }: { readonly question: string; readonly agent: AgentUsed },
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const asking = Effect.gen(function* () {
      const [found] = yield* sql<{ busy: number }>`
        SELECT EXISTS (
          SELECT 1 FROM side_questions WHERE application_id = a.id AND state = 'working'
        ) AS busy
        FROM applications a WHERE a.id = ${application}
      `;
      if (found === undefined) return yield* new ApplicationNotFound({ id: application });
      if (found.busy === 1) return yield* new SideChatBusy({ id: application });
      const insert = SqlSchema.findOne({
        Request: Schema.Void,
        Result: Schema.Struct({ id: Schema.Int }),
        execute: () => sql`
          INSERT INTO side_questions ${sql.insert({
            application_id: application,
            question,
            agent_json: JSON.stringify(agent),
            state: "working",
            asked_at: at,
          })} RETURNING id
        `,
      });
      return (yield* insert()).id;
    });
    return yield* sql.withTransaction(asking);
  });

/** How a question ends. */
export type SideEnd =
  | { readonly state: "answered"; readonly answer: string }
  | { readonly state: "failed"; readonly why: SideFailure }
  | { readonly state: "stopped" | "appClosed" };

/** Ends question `id` if it still works. One the person deleted meanwhile stays gone. */
export const endSideQuestion = (id: number, end: SideEnd) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      UPDATE side_questions SET ${sql.update({ ...end, ended_at: yield* now })}
      WHERE id = ${id} AND state = 'working'
    `;
  });

/** Keeps that the agent of question `id` is about to be told what only a confirmed site gives. */
export const toldOnSite = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE side_questions SET on_site = 1 WHERE id = ${id}`;
  });

/** The ids of the questions at work in the side chat of `application`, or in every one. */
export const workingSideQuestions = (application?: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const of = application === undefined ? sql`TRUE` : sql`application_id = ${application}`;
    const rows = yield* sql<{ id: number }>`
      SELECT id FROM side_questions WHERE state = 'working' AND ${of} ORDER BY id
    `;
    return rows.map(({ id }) => id);
  });

/** Ends, as the app starts and before it asks any, the questions it closed on. */
export const endSideQuestions = Effect.gen(function* () {
  for (const id of yield* workingSideQuestions())
    yield* endSideQuestion(id, { state: "appClosed" });
});

/** Deletes the side chat of `application`. */
export const clearSideChat = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`DELETE FROM side_questions WHERE application_id = ${application}`;
  });
