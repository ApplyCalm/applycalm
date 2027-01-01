import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import profile from "../../src/migrations/0001_profile.ts";
import profileScreen from "../../src/migrations/0002_profile_screen.ts";
import entryUseInCvs from "../../src/migrations/0003_entry_use_in_cvs.ts";
import { listEntries } from "../../src/profile.ts";
import { DATABASE_FILE, storageLayer } from "../../src/storage.ts";
import { inFolder, run } from "../folder.ts";

/** The file as the version before an entry kept its job's id left it, with three migrations. */
const before = (folder: string) =>
  SqliteMigrator.layer({
    loader: SqliteMigrator.fromRecord({
      "0001_profile": profile,
      "0002_profile_screen": profileScreen,
      "0003_entry_use_in_cvs": entryUseInCvs,
    }),
  }).pipe(Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })));

// Made-up data only (AGENTS.md, rule 8).
const row = (type: string, org: string, title: string, start: string | null) => ({
  type,
  org,
  title,
  start_date: start,
  end_date: null,
  verified_bullets_json: "[]",
  skills_json: "[]",
});

const addTheOldWay = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`INSERT INTO experience_items ${sql.insert([
    row("role", "Orchard Lane", "Support Engineer", "2021"),
    row("role", "Orchard Lane", "Senior Support Engineer", "2023-04"),
    row("project", "Orchard Lane", "Help pages", null),
    row("achievement", "Kestrel Maps", "Map prize", null),
    row("education", "Orchard Lane", "Support course", "2020"),
  ])}`;
});

void test("an entry kept before the job's id joins the latest job at its company", () =>
  inFolder(async (folder) => {
    await run(before(folder), addTheOldWay);
    const entries = await run(storageLayer(folder), listEntries);
    const roleOf = (title: string) => entries.find((entry) => entry.title === title)?.roleId;
    const senior = entries.find((entry) => entry.title === "Senior Support Engineer")?.id;
    assert.ok(senior !== undefined);
    assert.ok(entries.some((entry) => entry.title === "Help pages"));
    assert.equal(roleOf("Help pages"), senior);
    assert.equal(roleOf("Map prize"), null);
    assert.equal(roleOf("Support course"), null);
    assert.equal(roleOf("Support Engineer"), null);
  }));
