// The job a run read, kept with the run's step as one change that the run's end comes wholly
// before or after (ARCHITECTURE §3.6), on a real store in a temporary folder.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Exit, ManagedRuntime } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, listApplications } from "../src/applications.ts";
import { recordJobOfRun, RunOfAnotherApplication } from "../src/record-job.ts";
import { endRun, runsOf, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { keptAlongside } from "./alongside.ts";
import { atTime, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8). The person pasted a link, so the job is not read yet.
const PASTED = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "# Support Engineer\n\nAnswer questions from community gardeners.",
  language: "en",
};
const KEPT = [["Orchard Lane", "Support Engineer"]];

/** An application whose job is not read yet, and a run of it at work. */
async function working(folder: string) {
  const application = await atTime(folder, NOW, addApplication(PASTED));
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  return { application, run };
}

/** The steps and the end that the run of `application` noted, in order. */
async function noted(folder: string, application: number) {
  const [run] = await inStore(folder, runsOf(application));
  return run?.events.map((event) => (event.kind === "step" ? event.step : event.kind));
}

const jobs = async (folder: string) =>
  (await inStore(folder, listApplications)).map((row) => [row.company, row.roleTitle]);

/**
 * Runs `act` at the first turn of the event loop that finds the applications folder in `folder`,
 * as Stop pressed while a record writes its first file. `ran` settles when it ran, and `stop`
 * ends the looking, for a record that fails before it makes the folder.
 */
function atFirstFile(folder: string, act: () => void) {
  let stopped = false;
  const ran = new Promise<void>((done, fail) => {
    const look = () => {
      if (stopped) {
        fail(new Error("The record made no applications folder"));
        return;
      }
      if (!existsSync(join(folder, "applications"))) {
        setImmediate(look);
        return;
      }
      act();
      done();
    };
    setImmediate(look);
  });
  return { ran, stop: () => (stopped = true) };
}

/** Runs `statement` on the store, as a test-only change to its schema. */
const onStore = (
  folder: string,
  statement: (sql: SqlClient.SqlClient) => Effect.Effect<unknown, unknown>,
) => inStore(folder, Effect.flatMap(SqlClient.SqlClient, statement));

void test("a run's record checks the run and keeps the job with no turn of the event loop between", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    const store = ManagedRuntime.make(storageLayer(folder));
    try {
      await store.runPromise(Effect.void);
      // runSync fails at any wait for the event loop, the only place the run's end can come.
      store.runSync(recordJobOfRun(folder, application, run, JOB));
    } finally {
      await store.dispose();
    }
    assert.deepEqual(await noted(folder, application), ["readJob"]);
    assert.deepEqual(await jobs(folder), KEPT);
  }));

void test("a run's record holds the store for no turn, though its fiber may yield at each step", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    const record = recordJobOfRun(folder, application, run, JOB);
    const { kept, loop, fiber } = await keptAlongside(folder, application, record);
    assert.deepEqual([...loop.failed, ...fiber.failed], []);
    assert.ok(kept && loop.writes > 0 && fiber.writes > 0);
    assert.deepEqual(await noted(folder, application), ["readJob"]);
  }));

void test("a run that ends once its record's first file is there ends after the whole record", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    const ender = ManagedRuntime.make(storageLayer(folder));
    try {
      await ender.runPromise(Effect.void);
      const ended = atFirstFile(folder, () =>
        ender.runSync(endRun(run, "ended", { kind: "ended", reason: "byPerson" })),
      );
      try {
        const recorded = await inStore(
          folder,
          Effect.exit(recordJobOfRun(folder, application, run, JOB)),
        );
        assert.ok(Exit.isSuccess(recorded));
        await ended.ran;
      } finally {
        ended.stop();
      }
      assert.deepEqual(await noted(folder, application), ["readJob", "ended"]);
      assert.deepEqual(await jobs(folder), KEPT);
    } finally {
      await ender.dispose();
    }
  }));

void test("a run's record whose job file cannot take its place changes nothing and leaves no file", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    await inStore(folder, recordJobOfRun(folder, application, run, JOB));
    const [dir = ""] = readdirSync(join(folder, "applications"));
    const kept = join(folder, "applications", dir);
    // A folder with a file in it, which no file can take the place of.
    rmSync(join(kept, "job.md"));
    mkdirSync(join(kept, "job.md"));
    writeFileSync(join(kept, "job.md", "notes.md"), "The person's notes");
    const again = { ...JOB, company: "Willow Row" };
    const recorded = await inStore(
      folder,
      Effect.exit(recordJobOfRun(folder, application, run, again)),
    );
    assert.ok(Exit.isFailure(recorded));
    assert.deepEqual(await jobs(folder), KEPT);
    assert.deepEqual(await noted(folder, application), ["readJob"]);
    assert.deepEqual(readdirSync(kept), ["job.md"]);
  }));

void test("a first record that fails leaves no folder, so the next takes the job's own name", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    // The store refuses the row's change, after the record made its folder.
    await onStore(
      folder,
      (sql) =>
        sql`CREATE TRIGGER refuse_job BEFORE UPDATE ON applications BEGIN SELECT RAISE(ABORT, 'full'); END`,
    );
    const refused = await inStore(
      folder,
      Effect.exit(recordJobOfRun(folder, application, run, JOB)),
    );
    assert.ok(Exit.isFailure(refused));
    assert.deepEqual(readdirSync(join(folder, "applications")), []);
    await onStore(folder, (sql) => sql`DROP TRIGGER refuse_job`);
    await inStore(folder, recordJobOfRun(folder, application, run, JOB));
    assert.deepEqual(readdirSync(join(folder, "applications")), [
      "2026-12-03-orchard-lane-support-engineer",
    ]);
    assert.deepEqual(await jobs(folder), KEPT);
    assert.deepEqual(await noted(folder, application), ["readJob"]);
  }));

void test("a record writes its job file anew, and follows no link left where it puts it first", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    await inStore(folder, recordJobOfRun(folder, application, run, JOB));
    const [dir = ""] = readdirSync(join(folder, "applications"));
    const kept = join(folder, "applications", dir);
    const notes = join(folder, "notes.md");
    writeFileSync(notes, "The person's notes");
    symlinkSync(notes, join(kept, "job.md.new"));
    const again = { ...JOB, company: "Willow Row" };
    await inStore(folder, recordJobOfRun(folder, application, run, again));
    assert.equal(readFileSync(notes, "utf8"), "The person's notes");
    assert.match(readFileSync(join(kept, "job.md"), "utf8"), /Willow Row/);
    assert.deepEqual(readdirSync(kept), ["job.md"]);
  }));

void test("a record for the run of another application changes nothing", () =>
  inFolder(async (folder) => {
    const { application, run } = await working(folder);
    const other = await atTime(folder, NOW, addApplication(PASTED));
    const error = await inStore(folder, Effect.flip(recordJobOfRun(folder, other, run, JOB)));
    assert.ok(error instanceof RunOfAnotherApplication);
    assert.equal(error.application, other);
    assert.equal(error.run, run);
    assert.deepEqual(await jobs(folder), [
      [null, null],
      [null, null],
    ]);
    assert.deepEqual(await noted(folder, application), []);
    assert.equal(existsSync(join(folder, "applications")), false);
  }));
