// The job a run read, kept with the run's step as one change that the run's end comes wholly
// before or after (ARCHITECTURE §3.6), on a real store in a temporary folder.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Exit, ManagedRuntime } from "effect";
import { addApplication, listApplications } from "../src/applications.ts";
import { recordJobOfRun } from "../src/record-job.ts";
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
 * as Stop pressed while a record writes its first file, and gives when it ran.
 */
const atFirstFile = (folder: string, act: () => void) =>
  new Promise<void>((done) => {
    const look = () => {
      if (!existsSync(join(folder, "applications"))) {
        setImmediate(look);
        return;
      }
      act();
      done();
    };
    setImmediate(look);
  });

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
      const recorded = await inStore(
        folder,
        Effect.exit(recordJobOfRun(folder, application, run, JOB)),
      );
      await ended;
      assert.deepEqual(await noted(folder, application), ["readJob", "ended"]);
      assert.ok(Exit.isSuccess(recorded));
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
