import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import profileScreen from "../../src/migrations/0002_profile_screen.ts";
import { listEntries } from "../../src/profile.ts";
import { DATABASE_FILE, storageLayer } from "../../src/storage.ts";
import { inFolder, run } from "../folder.ts";

/** The file as the version before the check box left it, with two migrations. */
const before = (folder: string) =>
  SqliteMigrator.layer({
    loader: SqliteMigrator.fromRecord({
      "0001_profile": profile,
      "0002_profile_screen": profileScreen,
    }),
  }).pipe(Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })));

// Made-up data only (AGENTS.md, rule 8).
const addTheOldWay = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO experience_items ${sql.insert({
    type: "project",
    org: "Orchard Lane",
    title: "Help pages",
    start_date: null,
    end_date: null,
    verified_bullets_json: '["Wrote the help pages for the billing page"]',
    skills_json: '["Writing"]',
  })}`;
});

void test("an entry kept before the check box may be used in CVs", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const [entry] = await run(storageLayer(folder), listEntries);
    assert.equal(entry?.useInCvs, true);
  }));
