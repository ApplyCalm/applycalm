// The storage test. It imports node:test, not bun:test, so the same file runs
// under `bun test`, under Electron's Node with --test, and inside Electron's
// main process. Each test opens a real SQLite file in runs/tmp.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { addApplication, listApplications, storageLayer } from "./storage.ts";

const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(here, "runs", "tmp"), { recursive: true });

// Each test gets its own folder and removes it in its own body, so a failed
// removal fails that test. main.ts stops before a root hook's result arrives.
async function withFile(body: (file: string) => Promise<void>) {
  const folder = mkdtempSync(join(here, "runs", "tmp", "db-"));
  try {
    await body(join(folder, "applycalm.db"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

// node:sqlite gives rows with a null prototype. Copy them, so deepEqual compares values only.
const plain = (rows: readonly object[]) => rows.map((row) => ({ ...row }));

// Builds the layer, runs the effect and closes the file again.
const withStorage = <A, E>(file: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(file))));

void test("keeps a row after the file is closed and opened again", () =>
  withFile(async (file) => {
    await withStorage(file, addApplication("Example Co", "Test Engineer"));
    const rows = await withStorage(file, listApplications);
    assert.deepEqual(rows, [
      { id: 1, company: "Example Co", role: "Test Engineer", status: "draft" },
    ]);
  }));

void test("runs each migration once, however often the file is opened", () =>
  withFile(async (file) => {
    await withStorage(file, Effect.void);
    const count = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ n: number }>`SELECT count(*) AS n FROM effect_sql_migrations`;
    });
    assert.deepEqual(plain(await withStorage(file, count)), [{ n: 1 }]);
  }));

void test("rolls back a transaction that fails", () =>
  withFile(async (file) => {
    const stop = new Error("stop after the insert");
    const insertThenFail = Effect.gen(function* () {
      yield* addApplication("Sample Ltd", "Data Analyst");
      assert.deepEqual(yield* listApplications, [
        { id: 1, company: "Sample Ltd", role: "Data Analyst", status: "draft" },
      ]);
      return yield* Effect.fail(stop);
    });
    const failing = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const result = yield* Effect.exit(sql.withTransaction(insertThenFail));
      // Closing SQLite also discards an unfinished transaction.
      assert.deepEqual(yield* listApplications, []);
      return yield* result;
    });
    await assert.rejects(withStorage(file, failing), (error: unknown) => error === stop);
    assert.deepEqual(await withStorage(file, listApplications), []);
  }));

void test("opens the file in WAL mode", () =>
  withFile(async (file) => {
    const mode = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ journal_mode: string }>`PRAGMA journal_mode`;
    });
    assert.deepEqual(plain(await withStorage(file, mode)), [{ journal_mode: "wal" }]);
  }));

void test("reads the SQLite version", () =>
  withFile(async (file) => {
    const version = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* sql<{ v: string }>`SELECT sqlite_version() AS v`;
    });
    const [row] = await withStorage(file, version);
    assert.match(row?.v ?? "", /^3\.\d+\.\d+$/);
    console.log(
      `sqlite ${row?.v}, ${"Bun" in globalThis ? "bun" : `electron ${process.versions.electron}`}`,
    );
  }));

void test("moves Effect's test clock without waiting", async () => {
  const sleeper = Effect.gen(function* () {
    const fiber = yield* Effect.forkChild(Effect.sleep("1 hour").pipe(Effect.as("woke")));
    yield* TestClock.adjust("1 hour");
    return yield* Fiber.join(fiber);
  });
  const started = performance.now();
  assert.equal(await Effect.runPromise(sleeper.pipe(Effect.provide(TestClock.layer()))), "woke");
  assert.ok(performance.now() - started < 1_000);
});
