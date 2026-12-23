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
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0007_runs": runs,
  "0010_messages": messages,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );
const after = (folder: string) =>
  layerOf(folder, { ...EARLIER, "0026_message_reads": messageReads });

const at = (minute: number) => `2026-12-01T08:${String(minute).padStart(2, "0")}:00.000Z`;
const FOUND = JSON.stringify([{ kind: "step", step: "foundJob", at: at(3) }]);

// Made-up data only (AGENTS.md, rule 8).
const kept = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const application = (id: number, source_url: string | null) =>
    sql`INSERT INTO applications ${sql.insert({ id, source_url, status: "in_progress", created_at: at(0), updated_at: at(0) })}`;
  const ran = (id: number, application_id: number, minute: number, events_json = "[]") =>
    sql`INSERT INTO agent_runs ${sql.insert({ id, application_id, harness_id: "codex", state: "ended", events_json, started_at: at(minute) })}`;
  const wrote = (id: number, application_id: number, minute: number) =>
    sql`INSERT INTO messages ${sql.insert({ id, application_id, text: `Message ${id}`, sent_at: at(minute) })}`;
  // A job link: one message before its run, one as its second began, one that waits.
  yield* application(1, "https://jobs.example.com/kestrel/frontend");
  yield* ran(1, 1, 2);
  yield* ran(2, 1, 5);
  yield* wrote(1, 1, 1);
  yield* wrote(2, 1, 5);
  yield* wrote(3, 1, 6);
  // From words, with its page found by run 4: a message sent before that was read by run 5.
  yield* application(2, "https://kestrelmaps.example/careers/frontend-maps");
  yield* ran(3, 2, 1);
  yield* ran(4, 2, 3, FOUND);
  yield* ran(5, 2, 4);
  yield* wrote(4, 2, 1);
  yield* wrote(5, 2, 2);
  // From words, with no page yet.
  yield* application(3, null);
  yield* ran(6, 3, 2);
  yield* wrote(6, 3, 1);
  yield* wrote(7, 3, 1);
});

void test("the messages from before name the run that read each, and the words of a search none", () =>
  inFolder(async (folder) => {
    await run(layerOf(folder, EARLIER), kept);
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT id, read_run, steered_at FROM messages ORDER BY id`);
    });
    const rows = [
      [1, 1],
      [2, 2],
      [3, null],
      [4, 0],
      [5, 5],
      [6, 0],
      [7, null],
    ].map(([id, read_run]) => ({ id, read_run, steered_at: null }));
    assert.deepEqual(await run(after(folder), read), rows);
  }));
