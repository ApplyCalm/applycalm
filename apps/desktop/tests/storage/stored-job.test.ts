// What the main process reads of an application that stands still, for its row, the list and its
// header to say so (Next 886 and 902). Made-up data only.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import type { NewRunEvent } from "@applycalm/core/run-events";
import { append, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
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

for (const [index, [name, note, needs]] of ENDS.entries())
  void test(`${name} reads as ${needs ?? "nothing to do"}`, async () => {
    const read = Effect.gen(function* () {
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
      return (yield* storedJob(id)).needs;
    });
    const workspace = join(folder, String(index));
    mkdirSync(workspace);
    const store = storageLayer(workspace);
    assert.equal(await Effect.runPromise(Effect.provide(read, store)), needs);
  });
