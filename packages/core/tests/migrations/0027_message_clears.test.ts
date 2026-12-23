import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import runs from "../../src/migrations/0007_runs.ts";
import messages from "../../src/migrations/0010_messages.ts";
import messageReads from "../../src/migrations/0026_message_reads.ts";
import messageClears from "../../src/migrations/0027_message_clears.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0007_runs": runs,
  "0010_messages": messages,
  "0026_message_reads": messageReads,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

// Made-up data only (AGENTS.md, rule 8).
const AT = "2026-12-01T08:00:00.000Z";
const kept = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO applications ${sql.insert({ id: 1, status: "in_progress", created_at: AT, updated_at: AT })}`;
  yield* sql`INSERT INTO messages ${sql.insert({ id: 1, application_id: 1, text: "Keep it short.", sent_at: AT, read_run: 3 })}`;
});

void test("a message from before stays as it was, and nothing counts as cleared", () =>
  inFolder(async (folder) => {
    await run(layerOf(folder, EARLIER), kept);
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clears = plain(yield* sql`SELECT id FROM message_clears`);
      const rows = plain(yield* sql`SELECT id, text, read_run, cleared_at FROM messages`);
      return { clears, rows };
    });
    const after = layerOf(folder, { ...EARLIER, "0027_message_clears": messageClears });
    assert.deepEqual(await run(after, read), {
      clears: [],
      rows: [{ id: 1, text: "Keep it short.", read_run: 3, cleared_at: null }],
    });
  }));
