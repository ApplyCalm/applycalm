import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { listCvs } from "../../src/cvs.ts";
import profile from "../../src/migrations/0001_profile.ts";
import profileScreen from "../../src/migrations/0002_profile_screen.ts";
import entryUseInCvs from "../../src/migrations/0003_entry_use_in_cvs.ts";
import entryRole from "../../src/migrations/0004_entry_role.ts";
import cvs from "../../src/migrations/0005_cvs.ts";
import { DATABASE_FILE, storageLayer } from "../../src/storage.ts";
import { inFolder, run } from "../folder.ts";

/** The file as a version before a CV refused such entries left it, with the CVs' table. */
const before = (folder: string) =>
  SqliteMigrator.layer({
    loader: SqliteMigrator.fromRecord({
      "0001_profile": profile,
      "0002_profile_screen": profileScreen,
      "0003_entry_use_in_cvs": entryUseInCvs,
      "0004_entry_role": entryRole,
      "0005_cvs": cvs,
    }),
  }).pipe(Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })));

// Made-up data only (AGENTS.md, rule 8).
const entry = (id: number, title: string, use: 0 | 1) => ({
  id,
  type: "project",
  org: "Orchard Lane",
  title,
  start_date: null,
  end_date: null,
  verified_bullets_json: "[]",
  skills_json: "[]",
  use_in_cvs: use,
});
const SAVED = "2026-12-01T08:00:00.000Z";
const cv = (name: string, entryIds: readonly number[]) => ({
  name,
  language: "en",
  title: "Support engineer",
  summary: "",
  entry_ids_json: JSON.stringify(entryIds),
  template: "clean-classic",
  updated_at: SAVED,
});

const addTheOldWay = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO experience_items ${sql.insert([
    entry(1, "Help pages", 1),
    entry(2, "Night courier", 0),
    entry(3, "Refund tickets", 1),
  ])}`;
  yield* sql`INSERT INTO cvs ${sql.insert([
    cv("Both", [3, 2, 1, 3, 2]),
    cv("Kept out", [2]),
    cv("As it was", [3, 1]),
  ])}`;
});

void test("a CV saved with an entry kept out of CVs, or one entry twice, shows each of the others once", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const saved = await run(storageLayer(folder), listCvs);
    assert.deepEqual(Object.fromEntries(saved.map((found) => [found.name, found.entryIds])), {
      Both: [3, 1],
      "Kept out": [],
      "As it was": [3, 1],
    });
    assert.ok(saved.every((found) => found.updatedAt === SAVED));
  }));
