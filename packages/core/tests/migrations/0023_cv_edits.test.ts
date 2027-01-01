import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import cvs from "../../src/migrations/0005_cvs.ts";
import cvEdits from "../../src/migrations/0023_cv_edits.ts";
import { layerOf } from "./layer.ts";
import { inFolder, plain, run } from "../folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const saved = (id: number, name: string) => ({
  id,
  name,
  language: "en",
  title: "Support engineer",
  summary: "Answers people about billing.",
  entry_ids_json: "[3,1]",
  template: "clean-classic",
  last_used_at: null,
  updated_at: "2026-12-01T08:00:00.000Z",
});
const keep = (row: ReturnType<typeof saved>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO cvs ${sql.insert(row)}`;
  });
const rows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return plain(yield* sql`SELECT * FROM cvs ORDER BY id`);
});

void test("a CV from before stays as it was, with no order for its skills and not removed", () =>
  inFolder(async (folder) => {
    const before = layerOf(folder, { "0005_cvs": cvs });
    const after = layerOf(folder, { "0005_cvs": cvs, "0023_cv_edits": cvEdits });
    await run(before, keep(saved(1, "Support")));
    // An older build writes a CV without the new column once the folder has it.
    await run(after, keep(saved(2, "Billing")));
    assert.deepEqual(await run(after, rows), [
      { ...saved(1, "Support"), skills_json: "[]", removed_at: null },
      { ...saved(2, "Billing"), skills_json: "[]", removed_at: null },
    ]);
    // No CV was deleted yet, so the next one takes the number after the last.
    const deleted = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT last_id FROM deleted_cvs`);
    });
    assert.deepEqual(await run(after, deleted), [{ last_id: 0 }]);
  }));
