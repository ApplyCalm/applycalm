// What the main process reads of an application that stands still, for its row, the list and its
// header to say so (Next 886 and 902). Made-up data only.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { addCv } from "@applycalm/core/cvs";
import { noteDownload } from "@applycalm/core/downloads";
import type { NewRunEvent } from "@applycalm/core/run-events";
import { append, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { storedJob } from "../../src/main/stored-job.ts";
import { testFolder } from "./folder.ts";

const folder = testFolder("stored-job");
const at = "2026-12-03T09:20:00.000Z";
const ENDS: readonly (readonly [string, NewRunEvent | undefined, string | undefined])[] = [
  ["a run that stopped", { kind: "ended", reason: "stopped", at }, "failed"],
  ["a run with no CV to choose", { kind: "noCv", at }, "agent"],
  ["a provider to confirm", { kind: "provider", provider: "acme.example", at }, "agent"],
  ["the person's own Stop", { kind: "ended", reason: "byPerson", at }, undefined],
  ["work that went on", undefined, undefined],
];

type Sql = SqlClient.SqlClient;

/** What an application whose run ended with `note` stands still for, once `since` happened. */
const needsAfter = (
  note: NewRunEvent | undefined,
  since: Effect.Effect<unknown, unknown, Sql> = Effect.void,
) =>
  Effect.gen(function* () {
    const id = yield* addApplication({
      company: "Kestrel Maps",
      roleTitle: "Map designer",
      location: null,
      sourceUrl: "https://kestrelmaps.example/jobs/1",
      status: "in_progress",
    });
    const run = yield* startRun(id, "codex");
    if (note !== undefined) yield* append(run, [note]);
    yield* endRun(run, note === undefined ? "ended" : "failed");
    yield* since;
    return (yield* storedJob(id)).needs;
  });

/** Reads `needs` in a new workspace of its own. */
async function needsIn(name: string, needs: ReturnType<typeof needsAfter>) {
  const workspace = join(folder, name);
  mkdirSync(workspace);
  return Effect.runPromise(Effect.provide(needs, storageLayer(workspace)));
}

for (const [index, [name, note, needs]] of ENDS.entries())
  void test(`${name} reads as ${needs ?? "nothing to do"}`, async () => {
    assert.equal(await needsIn(String(index), needsAfter(note)), needs);
  });

void test("a run with no CV to choose can be tried again once the person added one", async () => {
  const adds = addCv({
    name: "Maps",
    language: "en",
    title: "Map designer",
    summary: "Draws maps.",
    entryIds: [],
    template: "clean-classic",
  });
  assert.equal(await needsIn("cv-added", needsAfter({ kind: "noCv", at }, adds)), "again");
  const later = Effect.gen(function* () {
    const [{ id } = assert.fail("The application is kept")] = yield* listApplications;
    yield* noteDownload(id, { file: "terms.pdf", kept: true });
    yield* adds;
  });
  assert.equal(await needsIn("cv-later", needsAfter({ kind: "noCv", at }, later)), "again");
  const stopped = { kind: "ended", reason: "stopped", at } as const;
  assert.equal(await needsIn("cv-there", needsAfter(stopped, adds)), "failed");
});
