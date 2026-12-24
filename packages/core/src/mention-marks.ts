// What becomes of a mention once the person deleted what it names (docs/T3_FEATURES.md §3). It
// stays with its message as a mark that holds no name, so the message says that something is gone.
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import type { Mention } from "./mentions.ts";
import { FieldsColumn, fromColumn, toColumn } from "./message-fields.ts";

/** Gives a mention as it is, or its mark when what it names was deleted. */
export type Mark = (mention: Mention) => Mention;

/** Marks by what the store holds now. */
export const marker = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<Pick<Mention, "kind" | "id">>`
    SELECT 'entry' AS kind, id FROM experience_items
    UNION ALL SELECT 'application' AS kind, id FROM applications
  `;
  const there = new Set(rows.map(({ kind, id }) => `${kind} ${String(id)}`));
  const mark: Mark = (mention) => {
    const { kind, id, deleted } = mention;
    if (deleted || there.has(`${kind} ${String(id)}`)) return mention;
    return { kind, id, title: "", org: "", deleted: true };
  };
  return mark;
});

const MentioningRow = Schema.Struct({
  id: Schema.Int,
  application: Schema.Int,
  fields: FieldsColumn,
});

/** Marks what was deleted in every message, and answers with the applications of those it changed. */
export const markMessages = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const mark = yield* marker;
  const mentioning = SqlSchema.findAll({
    Request: Schema.Void,
    Result: MentioningRow,
    execute: () => sql`
      SELECT id, application_id AS application, fields FROM messages
      WHERE fields LIKE '%"mentions"%'
    `,
  });
  const changed = new Set<number>();
  for (const { id, application, fields } of yield* mentioning(undefined)) {
    const { mentions = [], ...rest } = fromColumn(fields);
    const marked = mentions.map(mark);
    if (marked.every((one, at) => one === mentions[at])) continue;
    yield* sql`UPDATE messages SET fields = ${toColumn({ ...rest, mentions: marked })} WHERE id = ${id}`;
    changed.add(application);
  }
  return [...changed];
});
