// No CV shows an entry kept out of CVs, or one entry twice (the owner, 2026-12-07). A CV saved
// before `addCv` refused both loses them here without asking, as the owner chose on 2026-12-08,
// since no release had shipped.
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const EntryIds = Schema.fromJsonString(Schema.Array(Schema.Int));
const Row = Schema.Struct({ id: Schema.Int, entryIds: EntryIds });

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const out = yield* sql<{ id: number }>`SELECT id FROM experience_items WHERE use_in_cvs = 0`;
  const keptOut = new Set(out.map((row) => row.id));
  const find = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Row,
    execute: () => sql`SELECT id, entry_ids_json AS entryIds FROM cvs`,
  });
  const save = SqlSchema.void({
    Request: Row,
    execute: (row) => sql`UPDATE cvs SET entry_ids_json = ${row.entryIds} WHERE id = ${row.id}`,
  });
  for (const { id, entryIds } of yield* find(undefined)) {
    const kept = [...new Set(entryIds)].filter((entry) => !keptOut.has(entry));
    if (kept.length < entryIds.length) yield* save({ id, entryIds: kept });
  }
});
