import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication, ApplicationNotFound, recordJob } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { moveApplication } from "@applycalm/core/tracking";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { recordOf } from "../../src/main/applications-view.ts";
import { parseRecord } from "../../src/shared/record.ts";

// Each test's database, in a folder of the build output that git ignores (AGENTS.md, rule 1).
const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
mkdirSync(runs, { recursive: true });
const fresh = () => mkdtempSync(join(runs, "record-view-"));
const run = <A, E>(folder: string, body: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(Effect.provide(body, storageLayer(folder)));

// Made-up data only (AGENTS.md, rule 8).
const ORCHARD = {
  company: null,
  roleTitle: null,
  location: "Leeds",
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "in_progress" as const,
};
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "Orchard Lane plans the volunteers of community gardens.\n\nEmail us your CV.",
  fit: { strengths: [], gaps: [] },
};

void test("a record carries its row, when the job was saved, and each move in the page's words", async () => {
  const folder = fresh();
  const id = await run(folder, addApplication(ORCHARD));
  await run(folder, recordJob(folder, id, JOB));
  await run(folder, moveApplication(id, "applied"));
  await run(folder, moveApplication(id, "in_progress"));
  const record = parseRecord(await run(folder, recordOf(folder, id)));
  assert.deepEqual(
    [record.application.role, record.application.status, record.site, record.cv, record.answers],
    ["Support Engineer", "inProgress", null, null, []],
  );
  assert.ok(Date.parse(record.savedAt) <= Date.parse(record.application.changedAt));
  assert.deepEqual(record.job, {
    language: "en",
    text: ["Orchard Lane plans the volunteers of community gardens.", "Email us your CV."],
  });
  assert.deepEqual(
    record.moves.map((move) => move.status),
    ["applied", "inProgress"],
  );
});

void test("the record of an application that is not there fails", async () => {
  const folder = fresh();
  await assert.rejects(run(folder, recordOf(folder, 4)), new ApplicationNotFound({ id: 4 }));
});
