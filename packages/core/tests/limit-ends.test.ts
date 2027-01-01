// What the last runs say of a usage limit (T3_FEATURES, the fallback agent). Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { addedWith, agentChoiceOf } from "../src/agent-choices.ts";
import {
  addApplication,
  ApplicationNotFound,
  listApplications,
  type NewApplication,
} from "../src/applications.ts";
import { startHelperRun, endHelperRun } from "../src/helpers.ts";
import { lastLimitEnd } from "../src/limit-ends.ts";
import { noteDownload } from "../src/downloads.ts";
import { limitEnd } from "../src/limit-waits.ts";
import type { AgentUsed, RunEndNote } from "../src/run-events.ts";
import { addRunEvent, endRun, runsOf, startRun } from "../src/runs.ts";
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

const isCodex = ({ cli }: AgentUsed) => cli === undefined;
const isClaude = ({ cli }: AgentUsed) => cli === "claude";
const lastOf = (by: (used: AgentUsed) => boolean) =>
  Effect.map(lastLimitEnd(by), (end) => end && [end.used.model, end.resetsAt]);

void test("the newest run of an agent that met its limit or did its work is read", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        const none = yield* lastOf(isCodex);
        yield* ran(id, codex, limit(RESET));
        yield* ran(id, claude, limit(LATER));
        yield* ran(id, claude);
        // None of these says whether the account has some of its limit left.
        yield* ran(id, codex, { kind: "ended", reason: "stopped" });
        yield* ran(id, codex, limit());
        yield* ran(id);
        yield* addRunEvent(yield* startRun(id, "codex"), codex);
        return [none, yield* lastOf(isCodex), yield* lastOf(isClaude)];
      }),
    );
    assert.deepEqual(seen, [undefined, [null, RESET], ["claude/opus", null]]);
  }));

void test("an end at a limit with no time is read only by who asks for it", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        const both = Effect.gen(function* () {
          const untimed = yield* lastLimitEnd(isCodex, 60_000);
          return [untimed?.atLimit, untimed?.resetsAt, (yield* lastLimitEnd(isCodex))?.resetsAt];
        });
        yield* ran(id, codex, limit(RESET));
        yield* ran(id, codex, limit());
        const met = yield* both;
        yield* ran(id, codex);
        return [met, yield* both];
      }),
    );
    assert.deepEqual(seen, [
      [true, null, RESET],
      [false, null, null],
    ]);
  }));

void test("a download that came after the end leaves the limit the run met", () =>
  inFolder(async (folder) => {
    const [end, runs] = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        yield* ran(id, codex, limit(RESET));
        yield* noteDownload(id, { file: "offer.pdf", kept: true });
        return [yield* lastOf(isCodex), yield* runsOf(id)] as const;
      }),
    );
    assert.deepEqual(end, [null, RESET]);
    assert.equal(runs.at(-1)?.events.at(-1)?.kind, "download");
    assert.equal(limitEnd(runs)?.resetsAt, RESET);
  }));

void test("the runs of other accounts never hide an agent's own, however many came since", () =>
  inFolder(async (folder) => {
    const end = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        yield* ran(id, codex, limit(RESET));
        yield* Effect.replicateEffect(ran(id, claude), 120, { discard: true });
        return yield* lastOf(isCodex);
      }),
    );
    assert.deepEqual(end, [null, RESET]);
  }));

void test("a run that ended before another met the limit doesn't hide it, though it began later", () =>
  inFolder(async (folder) => {
    const ends = await run(
      Layer.merge(storageLayer(folder), TestClock.layer()),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        yield* TestClock.setTime(Date.parse("2026-12-03T11:00:00.000Z"));
        const met = yield* startRun(id, "codex");
        yield* addRunEvent(met, codex);
        // A helper of that run, which answers while the run goes on.
        yield* at("11:15");
        const helper = yield* startHelperRun(met, { harness: "codex" });
        yield* addRunEvent(helper.id, codex);
        yield* endHelperRun(helper.id);
        assert.deepEqual(yield* lastOf(isCodex), [null, null]);
        yield* TestClock.setTime(Date.parse("2026-12-03T12:00:00.000Z"));
        yield* endRun(met, "failed", limit(RESET));
        const stands = yield* lastOf(isCodex);
        yield* ran(id, claude);
        const beside = yield* lastOf(isCodex);
        yield* TestClock.setTime(Date.parse("2026-12-03T13:00:00.000Z"));
        yield* ran(id, codex);
        return [stands, beside, yield* lastOf(isCodex)];
      }),
    );
    assert.deepEqual(ends, [
      [null, RESET],
      [null, RESET],
      [null, null],
    ]);
  }));

const at = (time: string) => TestClock.setTime(Date.parse(`2026-12-03T${time}:00.000Z`));

void test("a run that was at work before the limit says nothing of it by its later end", () =>
  inFolder(async (folder) => {
    const ends = await run(
      Layer.merge(storageLayer(folder), TestClock.layer()),
      Effect.gen(function* () {
        const met = Effect.map(lastLimitEnd(isCodex, 24 * 60 * 60_000), (end) => end?.atLimit);
        const id = yield* addApplication(job);
        yield* at("10:00");
        const beside = yield* startRun(id, "codex");
        yield* addRunEvent(beside, codex);
        yield* at("11:00");
        yield* ran(id, codex, limit());
        yield* at("11:30");
        yield* endRun(beside, "ended");
        const stands = yield* met;
        // Many ends of the same kind come between, so the limit is on a later page of the runs.
        yield* Effect.replicateEffect(ran(id, claude), 30, { discard: true });
        const still = yield* met;
        yield* at("12:00");
        yield* ran(id, codex);
        return [stands, still, yield* met];
      }),
    );
    assert.deepEqual(ends, [true, true, false]);
  }));

void test("an application is added with its agent, or not at all", () =>
  inFolder(async (folder) => {
    const [picked, count] = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addedWith(CLAUDE, addApplication(job));
        // No application has this id, so the pick can't be kept.
        const inserted: number[] = [];
        const adding = Effect.map(addApplication(job), (added) => {
          inserted.push(added);
          return 99;
        });
        const error = yield* Effect.flip(addedWith(CLAUDE, adding));
        assert.deepEqual(error, new ApplicationNotFound({ id: 99 }));
        assert.equal(inserted.length, 1);
        assert.ok(!(yield* listApplications).some((row) => inserted.includes(row.id)));
        return [yield* agentChoiceOf(id), (yield* listApplications).length] as const;
      }),
    );
    assert.deepEqual({ ...picked }, CLAUDE);
    assert.equal(count, 1);
  }));
