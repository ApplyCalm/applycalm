// What the last runs say of a usage limit (T3_FEATURES, the fallback agent). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addedWith, agentChoiceOf } from "../src/agent-choices.ts";
import { addApplication, listApplications, type NewApplication } from "../src/applications.ts";
import { limitEnds } from "../src/limit-ends.ts";
import type { RunEndNote } from "../src/run-events.ts";
import { addRunEvent, endRun, startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

const RESET = "2026-12-03T14:00:00.000Z";
const LATER = "2026-12-04T14:00:00.000Z";
const job: NewApplication = {
  company: "Orchard Lane",
  roleTitle: "Systems Designer",
  location: "Remote",
  sourceUrl: "https://orchard-lane.example/jobs/7",
  status: "in_progress",
};
const OWN = { account: null, model: null, effort: null, serviceTier: null };
const CLAUDE = { ...OWN, cliModel: "claude/opus" };
const codex = { kind: "agentUsed", ...OWN, accountName: null } as const;
const claude = { ...codex, cli: "claude", model: "claude/opus" } as const;
const limit = (resetsAt?: string): RunEndNote => ({
  kind: "ended",
  reason: "usageLimit",
  ...(resetsAt === undefined ? {} : { resetsAt }),
});

/** A run of `application` that `agent` did, or that never named one, and which ended with `note`. */
const ran = (application: number, agent?: typeof codex | typeof claude, note?: RunEndNote) =>
  Effect.gen(function* () {
    const id = yield* startRun(application, "codex");
    if (agent) yield* addRunEvent(id, agent);
    yield* endRun(id, note === undefined ? "ended" : "failed", note);
  });

void test("the runs that reached a limit or did their work are read, the newest first", () =>
  inFolder(async (folder) => {
    const ends = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        yield* ran(id, codex, limit(RESET));
        yield* ran(id, claude);
        yield* ran(id, claude, limit(LATER));
        // None of these says whether the account has some of its limit left.
        yield* ran(id, codex, { kind: "ended", reason: "stopped" });
        yield* ran(id, codex, limit());
        yield* ran(id);
        yield* addRunEvent(yield* startRun(id, "codex"), codex);
        return yield* limitEnds;
      }),
    );
    assert.deepEqual(
      ends.map(({ used, resetsAt }) => [used.cli ?? "codex", used.model, resetsAt]),
      [
        ["claude", "claude/opus", LATER],
        ["claude", "claude/opus", null],
        ["codex", null, RESET],
      ],
    );
  }));

void test("an application is added with its agent, or not at all", () =>
  inFolder(async (folder) => {
    const [picked, count] = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addedWith(CLAUDE, addApplication(job));
        // No application has this id, so the pick can't be kept.
        yield* Effect.exit(addedWith(CLAUDE, Effect.as(addApplication(job), 99)));
        return [yield* agentChoiceOf(id), (yield* listApplications).length] as const;
      }),
    );
    assert.deepEqual({ ...picked }, CLAUDE);
    assert.equal(count, 1);
  }));
