import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import messages from "../../src/migrations/0010_messages.ts";
import messageClears from "../../src/migrations/0027_message_clears.ts";
import messageRewinds from "../../src/migrations/0039_message_rewinds.ts";
import { clearsOf } from "../../src/message-clear.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, run } from "../folder.ts";

const EARLIER = {
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0010_messages": messages,
  "0027_message_clears": messageClears,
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
  yield* sql`INSERT INTO message_clears ${sql.insert({ id: 1, application_id: 1, cleared_at: AT, last_run: 3, agent_words: 2 })}`;
});

void test("a clear from before stays one that took everything before it", () =>
  inFolder(async (folder) => {
    await run(layerOf(folder, EARLIER), kept);
    const after = layerOf(folder, { ...EARLIER, "0039_message_rewinds": messageRewinds });
    assert.deepEqual(await run(after, clearsOf(1)), [{ id: 1, at: AT, run: 3, words: 2 }]);
  }));
