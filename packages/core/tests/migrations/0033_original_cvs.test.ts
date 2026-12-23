import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import cvs from "../../src/migrations/0005_cvs.ts";
import originalCvs from "../../src/migrations/0033_original_cvs.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

// Made-up data only (AGENTS.md, rule 8).
const CV = {
  id: 4,
  name: "Support",
  language: "en",
  title: "Support engineer",
  summary: "Answers people about billing.",
  entry_ids_json: "[]",
  template: "clean-classic",
  last_used_at: null,
  updated_at: "2026-12-01T08:00:00.000Z",
};

void test("a CV from before stays as it was, with no file kept, and takes its file's row with it", () =>
  inFolder(async (folder) => {
    await run(
      layerOf(folder, { "0005_cvs": cvs }),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO cvs ${sql.insert(CV)}`;
      }),
    );
    const after = layerOf(folder, { "0005_cvs": cvs, "0033_original_cvs": originalCvs });
    const both = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const kept = plain(yield* sql`SELECT * FROM cvs`);
      return { kept, files: plain(yield* sql`SELECT cv_id FROM cv_originals`) };
    });
    assert.deepEqual(await run(after, both), { kept: [CV], files: [] });
    const deleted = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`PRAGMA foreign_keys = ON`;
      const file = { name: "a.pdf", file: "a.pdf", kind: "pdf", bytes: 1, digest: "", has_text: 1 };
      yield* sql`INSERT INTO cv_originals ${sql.insert({ cv_id: CV.id, ...file })}`;
      yield* sql`DELETE FROM cvs`;
      return yield* both;
    });
    assert.deepEqual(await run(after, deleted), { kept: [], files: [] });
  }));
