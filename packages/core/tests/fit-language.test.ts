// The language an application goes out in (ARCHITECTURE §12.5): the posting's, or the one the person
// picks on the fit card.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addApplication, applicationFolder, recordJob } from "../src/applications.ts";
import { chooseCv, languageGoingOut, proposeCv, recordedJob } from "../src/fit.ts";
import { storageLayer } from "../src/storage.ts";
import { atTime, FIT, JOB, NOW, REASONS, recorded } from "./fit-job.ts";
import { inFolder, run } from "./folder.ts";

void test("the application goes out in the posting's language until the person picks another", () =>
  inFolder(async (folder) => {
    const { application, runId, maps } = await recorded(folder);
    const german = { ...JOB, language: "DE" };
    await atTime(folder, NOW, recordJob(folder, application, german));
    const language = async () =>
      (await run(storageLayer(folder), recordedJob(folder, application))).language;
    assert.equal(await language(), "de");
    await atTime(folder, NOW, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await atTime(folder, NOW, chooseCv(application, maps, "pt-br"));
    assert.equal(await language(), "pt-BR");
  }));

void test("a job an earlier build recorded goes out in the language of its text", () =>
  inFolder(async (folder) => {
    const { application } = await recorded(folder);
    await atTime(
      folder,
      NOW,
      recordJob(folder, application, { ...JOB, description: "نبحث عن مهندسة واجهات." }),
    );
    const forget = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET language = NULL`;
    });
    await run(storageLayer(folder), forget);
    const job = await run(storageLayer(folder), recordedJob(folder, application));
    assert.equal(job.language, "ar");
    // The fit card shows the language the turns work in.
    assert.equal(await run(storageLayer(folder), languageGoingOut(folder, application)), "ar");
  }));

void test("an earlier build's job with its posting's file gone shows no language, and still opens", () =>
  inFolder(async (folder) => {
    const { application } = await recorded(folder);
    const forget = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET language = NULL`;
    });
    await run(storageLayer(folder), forget);
    const dir = await run(storageLayer(folder), applicationFolder(application));
    assert.ok(dir !== null);
    rmSync(join(folder, dir, "job.md"));
    assert.equal(await run(storageLayer(folder), languageGoingOut(folder, application)), null);
  }));

void test("an application whose job is not recorded has no language yet", () =>
  inFolder(async (folder) => {
    const link = { sourceUrl: "https://jobs.example.com/orchard-lane/support" };
    const job = { company: null, roleTitle: null, location: null, ...link };
    const application = await atTime(
      folder,
      NOW,
      addApplication({ ...job, status: "in_progress" }),
    );
    assert.equal(await run(storageLayer(folder), languageGoingOut(folder, application)), null);
  }));

// JSON leaves both of these line ends as they are, and a posting's title can hold either.
void test("a job whose title holds a line end of Unicode's own is read back as it was recorded", () =>
  inFolder(async (folder) => {
    for (const end of ["\u2028", "\u2029"]) {
      const { application } = await recorded(folder);
      const job = { ...JOB, role: `Data${end}Analyst` };
      await atTime(folder, NOW, recordJob(folder, application, job));
      assert.deepEqual(await run(storageLayer(folder), recordedJob(folder, application)), job);
    }
  }));
