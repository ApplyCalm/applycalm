import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import { loadProfile } from "../../src/profile.ts";
import { DATABASE_FILE, storageLayer } from "../../src/storage.ts";
import { inFolder, run } from "../folder.ts";

/** The file as the first version of the app left it, with the first migration only. */
const firstVersion = (folder: string) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord({ "0001_profile": profile }) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );

// Made-up data only (AGENTS.md, rule 8).
const saveTheOldWay = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO candidate_profile ${sql.insert({
    id: 1,
    full_name: "Rana Example",
    email: "rana@example.com",
    phone: null,
    location: "Alexandria",
    links_json: "[]",
    work_auth_json: "[]",
    preferences_json: "{}",
    updated_at: "2026-12-01T08:00:00.000Z",
  })}`;
});

void test("a profile saved before the screen's fields keeps its values, with them empty", () =>
  inFolder(async (folder) => {
    await run(firstVersion(folder), saveTheOldWay);
    const loaded = await run(storageLayer(folder), loadProfile);
    assert.deepEqual(loaded, {
      fullName: "Rana Example",
      headline: null,
      notice: null,
      languages: [],
      email: "rana@example.com",
      phone: null,
      location: "Alexandria",
      links: [],
      workAuthorization: [],
      preferences: {},
      updatedAt: "2026-12-01T08:00:00.000Z",
    });
  }));
