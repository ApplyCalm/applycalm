// The language an application goes out in (ARCHITECTURE §12.5): the posting's, or the one the person
// picks on the fit card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { recordJob } from "../src/applications.ts";
import { chooseCv, proposeCv, recordedJob } from "../src/fit.ts";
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
  }));
