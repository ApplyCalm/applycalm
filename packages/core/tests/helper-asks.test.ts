// The person's yes before a helper's provider gets anything of theirs (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { agreedTo, agreeTo, declineHelper } from "@applycalm/core/helper-asks";
import {
  helperRunStatus,
  helpersOf,
  startHelperRun,
  stopChildRuns,
  stopHelperRun,
} from "@applycalm/core/helpers";
import { startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

function withFolder(body: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-helper-asks-"));
  return body(folder).finally(() => rmSync(folder, { recursive: true, force: true }));
}

// Made-up data only (AGENTS.md, rule 8).
const APP = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/harbor-grid/staff-ui",
  status: "in_progress" as const,
};
const TASK = "Check the gaps.";
const asks = (to: string) => ({ harness: to, task: TASK, asks: to });

const statesOf = async (folder: string, application: number) =>
  (await store(folder, helpersOf(application))).map(({ state }) => state);

void test("a helper waits for the person's yes, which starts every one that asks for the same provider", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const other = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const first = await store(folder, startHelperRun(parent, asks("claude")));
    const second = await store(folder, startHelperRun(parent, asks("claude")));
    await store(folder, startHelperRun(parent, asks("grok")));
    assert.deepEqual(await statesOf(folder, application), ["asking", "asking", "asking"]);
    assert.equal((await store(folder, helperRunStatus(parent, first.id))).asking, true);
    assert.deepEqual(await store(folder, agreedTo(application)), []);

    const agreed = await store(folder, agreeTo(application, first.id));
    assert.deepEqual(agreed, [first.id, second.id]);
    assert.deepEqual(await statesOf(folder, application), ["working", "working", "asking"]);
    assert.equal((await store(folder, helperRunStatus(parent, first.id))).asking, false);
    assert.deepEqual(await store(folder, agreedTo(application)), ["claude"]);
    // A second press finds none that still asks, and another application has no yes.
    assert.deepEqual(await store(folder, agreeTo(application, first.id)), []);
    assert.deepEqual(await store(folder, agreedTo(other)), []);
    assert.deepEqual(await store(folder, agreeTo(other, second.id)), []);
  }));

void test("the person's no ends a helper that asks, and a yes after it starts nothing", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const { id } = await store(folder, startHelperRun(parent, asks("claude")));
    await store(folder, declineHelper(application, id));
    assert.deepEqual(await statesOf(folder, application), ["declined"]);
    const heard = await store(folder, helperRunStatus(parent, id));
    assert.deepEqual([heard.status, heard.declined, heard.asking], ["ended", true, false]);
    assert.deepEqual(await store(folder, agreeTo(application, id)), []);
    assert.deepEqual(await store(folder, agreedTo(application)), []);
    // A no that comes after the yes leaves the helper at work.
    const late = await store(folder, startHelperRun(parent, asks("claude")));
    await store(folder, agreeTo(application, late.id));
    await store(folder, declineHelper(application, late.id));
    assert.deepEqual(await statesOf(folder, application), ["declined", "working"]);
  }));

void test("a helper that asks ends with its turn or by a Stop, and what the person asked counts as their yes", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const first = await store(folder, startHelperRun(parent, asks("claude")));
    await store(folder, startHelperRun(parent, asks("claude")));
    await store(folder, stopHelperRun(first.id, "byPerson"));
    await store(folder, stopChildRuns(parent, "stopped"));
    assert.deepEqual(await statesOf(folder, application), ["byPerson", "turnEnded"]);
    const own = { harness: "grok", task: TASK, by: "person" as const, agreed: "grok" };
    await store(folder, startHelperRun(parent, own));
    assert.deepEqual(await store(folder, agreedTo(application)), ["grok"]);
  }));

/** Moves the start of helper `id`, and all it was saved with then, to `at`. */
const startedAt = (id: number, at: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE agent_runs SET started_at = ${at} WHERE id = ${id}`;
  });

void test("a helper's work counts from the person's yes, and one that never got it did no work", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "codex"));
    const long = "2026-12-20T09:00:00.000Z";
    const start = async (to?: string) => {
      const { id } = await store(
        folder,
        startHelperRun(parent, { harness: "x", task: TASK, asks: to }),
      );
      await store(folder, startedAt(id, long));
      return id;
    };
    await start();
    const agreed = await start("claude");
    await store(folder, agreeTo(application, agreed));
    await start("grok");
    await store(folder, declineHelper(application, await start("pi:openai")));
    const [free, yes, waits, no] = await store(folder, helpersOf(application));
    assert.equal(free?.workedFrom, long);
    assert.ok(yes?.workedFrom && yes.workedFrom > long);
    assert.deepEqual([waits?.workedFrom, no?.workedFrom], [null, null]);
  }));

void test("a helper on Codex keeps the place it would tell while it waits, and only then", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const parent = await store(folder, startRun(application, "claude"));
    const place = "https://llm.made-up.example";
    const openAi = { ...asks("codex:own@openai"), sends: { place: null } };
    const other = { ...asks("codex:own@other"), sends: { place, moved: true as const } };
    const first = await store(folder, startHelperRun(parent, openAi));
    await store(folder, startHelperRun(parent, other));
    await store(folder, startHelperRun(parent, asks("claude")));
    const sent = async () =>
      (await store(folder, helpersOf(application))).map((helper) => helper.sends);
    assert.deepEqual(await sent(), [{ place: null }, { place, moved: true }, undefined]);
    await store(folder, agreeTo(application, first.id));
    assert.deepEqual(await sent(), [undefined, { place, moved: true }, undefined]);
  }));
