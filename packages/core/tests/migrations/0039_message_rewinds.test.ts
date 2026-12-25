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
import messageRewinds from "../../src/migrations/0039_message_rewinds.ts";
import { clearsOf } from "../../src/message-clear.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, run } from "../folder.ts";

const EARLIER = {
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0007_runs": runs,
  "0010_messages": messages,
  "0026_message_reads": messageReads,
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

/** A message of the application that run 3 read, sent into it at `steered_at` if at all. */
const sent = (id: number, steered_at: string | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const row = { id, application_id: 1, text: "Hi", sent_at: AT, read_run: 3, steered_at };
    yield* sql`INSERT INTO messages ${sql.insert(row)}`;
  });

const said = (at: string) => ({ kind: "agent", text: "Hi", at });
/** Run 3, whose agent spoke at the two times, with a step between them. */
const worked = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const events = [
    said("2026-12-01T09:00:00.000Z"),
    { kind: "step", step: "readPage", at: "2026-12-01T09:01:00.000Z" },
    said("2026-12-01T09:03:00.000Z"),
  ];
  const row = { id: 3, application_id: 1, harness_id: "codex", state: "ended", started_at: AT };
  yield* sql`INSERT INTO agent_runs ${sql.insert({ ...row, events_json: JSON.stringify(events) })}`;
});

void test("messages sent into a run before keep their place among the agent's words, and their order", () =>
  inFolder(async (folder) => {
    const earlier = Effect.gen(function* () {
      yield* kept;
      yield* worked;
      yield* sent(1, null);
      yield* sent(2, "2026-12-01T09:05:00.000Z");
      yield* sent(3, "2026-12-01T09:01:00.000Z");
    });
    await run(layerOf(folder, EARLIER), earlier);
    const places = Effect.flatMap(
      SqlClient.SqlClient,
      (sql) => sql<{ words: number | null; nth: number | null }>`
        SELECT steered_words AS words, steered_nth AS nth FROM messages ORDER BY id
      `,
    );
    const after = layerOf(folder, { ...EARLIER, "0039_message_rewinds": messageRewinds });
    assert.deepEqual(
      (await run(after, places)).map(({ words, nth }) => [words, nth]),
      [
        [null, null],
        [2, 2],
        [1, 1],
      ],
    );
  }));
