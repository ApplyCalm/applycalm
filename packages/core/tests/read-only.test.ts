// The workspace opened to be read alone, as the command line tool opens it (ARCHITECTURE §9).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, ManagedRuntime } from "effect";
import { addApplication, listApplications } from "../src/applications.ts";
import { attentionOf } from "../src/attention.ts";
import { goesOnAtReset, limitWaits } from "../src/limit-waits.ts";
import { readWorkspace } from "../src/read-only.ts";
import { endRun, startRun } from "../src/runs.ts";
import { DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Orchard Lane",
  roleTitle: "Baker",
  location: null,
  sourceUrl: "https://orchard-lane.example/jobs/1",
  status: "in_progress",
} as const;

const companies = Effect.map(listApplications, (all) => all.map(({ company }) => company));

const change = (folder: string, statement: string) => {
  const database = new DatabaseSync(join(folder, DATABASE_FILE));
  try {
    database.exec(statement);
  } finally {
    database.close();
  }
};

/** The migrations the workspace in `folder` says it had. */
const migrated = (folder: string) => {
  const database = new DatabaseSync(join(folder, DATABASE_FILE), { readOnly: true });
  try {
    return database.prepare("SELECT migration_id, name FROM effect_sql_migrations").all();
  } finally {
    database.close();
  }
};

/** Why the workspace in `folder` was not read. */
const refused = (folder: string) =>
  Effect.runPromise(
    readWorkspace(folder, companies).pipe(
      Effect.map(() => "read"),
      Effect.catchTag("WorkspaceUnread", ({ why }) => Effect.succeed(why)),
    ),
  );

void test("a workspace no app has open is read, and its file stays as it was", () =>
  inFolder(async (folder) => {
    await run(storageLayer(folder), addApplication(JOB));
    const before = readFileSync(join(folder, DATABASE_FILE));
    assert.deepEqual(await Effect.runPromise(readWorkspace(folder, companies)), ["Orchard Lane"]);
    assert.deepEqual(readFileSync(join(folder, DATABASE_FILE)), before);
    // The app opens it as before.
    assert.deepEqual(await run(storageLayer(folder), companies), ["Orchard Lane"]);
  }));

void test("a workspace the app has open is read, and the app writes on meanwhile", () =>
  inFolder(async (folder) => {
    const app = ManagedRuntime.make(storageLayer(folder));
    try {
      await app.runPromise(addApplication(JOB));
      const reading = Effect.gen(function* () {
        const first = yield* companies;
        yield* Effect.promise(() => app.runPromise(addApplication({ ...JOB, company: "Later" })));
        return [first, yield* companies];
      });
      // One read sees one moment, whatever the app writes while it lasts.
      assert.deepEqual(await Effect.runPromise(readWorkspace(folder, reading)), [
        ["Orchard Lane"],
        ["Orchard Lane"],
      ]);
      assert.equal((await Effect.runPromise(readWorkspace(folder, companies))).length, 2);
    } finally {
      await app.dispose();
    }
  }));

void test("nothing can be written through it", () =>
  inFolder(async (folder) => {
    await run(storageLayer(folder), addApplication(JOB));
    const writing = Effect.runPromise(readWorkspace(folder, addApplication(JOB)));
    await assert.rejects(writing, (error) => inspect(error).includes("readonly database"));
    assert.equal((await Effect.runPromise(readWorkspace(folder, companies))).length, 1);
  }));

void test("a folder with no workspace is left without one", () =>
  inFolder(async (folder) => {
    assert.equal(await refused(folder), "none");
    assert.equal(await refused(join(folder, "gone")), "none");
    assert.equal(existsSync(join(folder, DATABASE_FILE)), false);
    mkdirSync(join(folder, "empty"));
    change(join(folder, "empty"), "CREATE TABLE other (id INTEGER)");
    assert.equal(await refused(join(folder, "empty")), "none");
  }));

void test("a workspace of an older or a newer build is refused, and stays at its version", () =>
  inFolder(async (folder) => {
    await run(storageLayer(folder), addApplication(JOB));
    for (const [build, statement] of [
      ["newer", "INSERT INTO effect_sql_migrations (migration_id, name) VALUES (9999, 'later')"],
      ["older", "DELETE FROM effect_sql_migrations WHERE migration_id > 20"],
    ] as const) {
      change(folder, statement);
      const before = migrated(folder);
      assert.equal(await refused(folder), build);
      assert.deepEqual(migrated(folder), before);
    }
    assert.equal(migrated(folder).length, 20);
  }));

void test("an application whose wait for a reset is over is read, and the app clears the wait", () =>
  inFolder(async (folder) => {
    const id = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const application = yield* addApplication({ ...JOB, status: "needs_you" });
        const first = yield* startRun(application, "codex");
        yield* endRun(first, "failed", { kind: "ended", reason: "stopped" });
        yield* endRun(yield* startRun(application, "codex"), "failed", {
          kind: "ended",
          reason: "stopped",
        });
        return application;
      }),
    );
    // It waited after its first run, and a second one began since.
    change(
      folder,
      `INSERT INTO limit_waits VALUES (${String(id)}, 1, '2999-01-01T00:00:00.000Z', 0)`,
    );
    const reading = Effect.all([attentionOf(id), goesOnAtReset(id)]);
    const [needs, goesOn] = await Effect.runPromise(readWorkspace(folder, reading));
    assert.equal(needs?.kind, "failed");
    assert.equal(goesOn, false);
    assert.deepEqual(await run(storageLayer(folder), limitWaits), []);
  }));
