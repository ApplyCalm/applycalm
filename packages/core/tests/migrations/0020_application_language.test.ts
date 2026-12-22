import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import applications from "../../src/migrations/0006_applications.ts";
import qaMemory from "../../src/migrations/0008_qa_memory.ts";
import applicationLanguage from "../../src/migrations/0020_application_language.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0001_profile": profile,
  "0005_cvs": cvs,
  "0006_applications": applications,
  "0008_qa_memory": qaMemory,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );
const before = (folder: string) => layerOf(folder, EARLIER);
const after = (folder: string) =>
  layerOf(folder, { ...EARLIER, "0020_application_language": applicationLanguage });

// Made-up data only (AGENTS.md, rule 8).
const saved = (id: number, answer: string, language: "en" | "ar") => ({
  id,
  question_canonical: `Question ${id}?`,
  question_variants_json: "[]",
  answer_text: answer,
  category: "custom",
  auto_fill: 1,
  language,
  updated_at: "2026-12-01T08:00:00.000Z",
});
const ANSWERS = [saved(2, "From 1 March", "en"), saved(5, "من أول مارس", "ar")];

const keep = (rows: readonly ReturnType<typeof saved>[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const row of rows) yield* sql`INSERT INTO qa_memory ${sql.insert(row)}`;
  });
const answers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return plain(yield* sql`SELECT * FROM qa_memory ORDER BY id`);
});

void test("the saved answers stay as they were, and one in a third language can join them", () =>
  inFolder(async (folder) => {
    await run(before(folder), keep(ANSWERS));
    const stayed = ANSWERS.map((row) => ({ ...row, language_code: null }));
    assert.deepEqual(await run(after(folder), answers), stayed);
    const german = { ...saved(6, "Ab dem 1. März", "en"), language_code: "de" };
    await run(after(folder), keep([german]));
    assert.deepEqual(await run(after(folder), answers), [...stayed, german]);
  }));

void test("an application from before has no language of its own", () =>
  inFolder(async (folder) => {
    await run(
      before(folder),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const at = "2026-12-01T08:00:00.000Z";
        const row = { status: "inbox", created_at: at, updated_at: at };
        yield* sql`INSERT INTO applications ${sql.insert(row)}`;
      }),
    );
    const read = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status, language FROM applications`);
    });
    assert.deepEqual(await run(after(folder), read), [{ status: "inbox", language: null }]);
  }));
