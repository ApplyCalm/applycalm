// What the person wrote to the agent in an application's message box (docs/T3_FEATURES.md §3).
// The feed shows each one, and every later turn of the application reads them all. Claude chose
// this while the owner was away (PROGRESS, Questions 19).
import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { statusOf } from "./applications.ts";

export const Message = Schema.Struct({ text: Schema.String, sentAt: Schema.String });
export type Message = typeof Message.Type;

/** Keeps the message the person sent about `application`, with when they sent it. */
export const keepMessage = (application: number, text: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    yield* sql`
      INSERT INTO messages ${sql.insert({ application_id: application, text, sent_at: at })}
    `;
  });

/** The messages the person sent about `application`, the first first. */
export const messagesOf = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Message,
      execute: (key) => sql`
        SELECT text, sent_at AS sentAt FROM messages WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
  });
