import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import applications from "../../src/migrations/0006_applications.ts";
import qaMemory from "../../src/migrations/0008_qa_memory.ts";
import applicationLanguage from "../../src/migrations/0020_application_language.ts";
import answerIds from "../../src/migrations/0051_answer_ids.ts";
import { DATABASE_FILE } from "../../src/storage.ts";
import { inFolder, plain, run } from "../folder.ts";

const EARLIER = {
  "0006_applications": applications,
  "0008_qa_memory": qaMemory,
  "0020_application_language": applicationLanguage,
};
const layerOf = (folder: string, migrations: Parameters<typeof SqliteMigrator.fromRecord>[0]) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

void test("the highest saved answer id stays reserved and every answer column stays intact", () =>
  inFolder(async (folder) => {
    const row = {
      id: 17,
      question_canonical: "Wann können Sie anfangen?",
      question_variants_json: "[]",
      answer_text: "Ab März",
      category: "logistics",
      auto_fill: 1,
      language: "en",
      updated_at: "2026-12-01T08:00:00.000Z",
      language_code: "de",
    };
    await run(
      layerOf(folder, EARLIER),
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`INSERT INTO qa_memory ${sql.insert(row)}`;
      }),
    );
    const after = layerOf(folder, { ...EARLIER, "0051_answer_ids": answerIds });
    await run(
      after,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        assert.deepEqual(plain(yield* sql`SELECT * FROM qa_memory`), [row]);
        assert.deepEqual(plain(yield* sql`SELECT last_id FROM saved_answer_ids`), [
          { last_id: 17 },
        ]);
      }),
    );
  }));
