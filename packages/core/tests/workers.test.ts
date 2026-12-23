// Who worked on an application, as its record lists them (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { failHelperRun, startHelperRun } from "@applycalm/core/helpers";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { keepDecision } from "@applycalm/core/tailor";
import { workedOn } from "@applycalm/core/workers";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

const store = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder))));

function withFolder(body: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-workers-"));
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
const AT = "2026-12-23T09:00:00.000Z";

void test("who worked on an application names each agent once with its helpers, and nobody where none helped", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const runWith = async (model: string) => {
      const run = await store(folder, startRun(application, "codex"));
      const agent = { account: null, accountName: null, model, effort: "high", serviceTier: null };
      await store(folder, addRunEvent(run, { kind: "agentUsed", ...agent }));
      return run;
    };
    await runWith("gpt-6.2-sol");
    assert.deepEqual(await store(folder, workedOn(application)), []);
    await runWith("gpt-6.2-luna");
    const third = await runWith("gpt-6.2-sol");
    const helper = await store(folder, startHelperRun(third, { harness: "codex", task: TASK }));
    const worked = await store(folder, workedOn(application));
    assert.deepEqual(
      worked.map(({ agent, helpers }) => [agent.model, helpers.map(({ id }) => id)]),
      [
        ["gpt-6.2-sol", [helper.id]],
        ["gpt-6.2-luna", []],
      ],
    );
  }));

void test("a helper the person asked stands under its own agent, and not under the run's", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const run = await store(folder, startRun(application, "codex"));
    const own = { account: null, accountName: null, effort: null, serviceTier: null };
    const sol = { ...own, model: "gpt-6.2-sol" };
    const opus = { ...own, cli: "claude" as const, model: "claude/opus" };
    await store(folder, addRunEvent(run, { kind: "agentUsed", ...sol }));
    const start = (agent: typeof sol, by?: "person") =>
      store(folder, startHelperRun(run, { harness: "made-up", task: TASK, agent, by }));
    const [byAgent, byPerson] = [await start(opus), await start(opus, "person")];
    const worked = await store(folder, workedOn(application));
    assert.deepEqual(
      worked.map(({ agent, helpers }) => [agent, helpers.map(({ id }) => id)]),
      [
        [sol, [byAgent.id]],
        [opus, [byPerson.id]],
      ],
    );
  }));

void test("a helper of the person's whose AI never ran is credited to no provider", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const run = await store(folder, startRun(application, "codex"));
    const own = { account: null, accountName: null, effort: null, serviceTier: null };
    const start = async (model: string) => {
      const agent = { ...own, model };
      const asked = { harness: "made-up", task: TASK, agent, by: "person" as const };
      return (await store(folder, startHelperRun(run, asked))).id;
    };
    await store(folder, failHelperRun(await start("claude/signed-out"), "notReady"));
    assert.deepEqual(await store(folder, workedOn(application)), []);
    await store(folder, failHelperRun(await start("claude/slow"), "outOfTime"));
    assert.deepEqual(
      (await store(folder, workedOn(application))).map(({ agent }) => agent.model),
      ["claude/slow"],
    );
  }));

void test("an account renamed between two runs is one agent, under its latest name", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const runAs = async (accountName: string) => {
      const run = await store(folder, startRun(application, "codex"));
      const traits = { model: "gpt-6.2-sol", effort: null, serviceTier: null };
      const account = { account: "made-up-account", accountName };
      await store(folder, addRunEvent(run, { kind: "agentUsed", ...account, ...traits }));
      return store(folder, startHelperRun(run, { harness: "codex", task: TASK }));
    };
    const [first, second] = [await runAs("Work"), await runAs("Garden work")];
    const worked = await store(folder, workedOn(application));
    assert.deepEqual(
      worked.map(({ agent, helpers }) => [agent.accountName, helpers.map(({ id }) => id)]),
      [["Garden work", [first.id, second.id]]],
    );
  }));

void test("an agent whose turn ended before its AI could run did not work on the application", () =>
  withFolder(async (folder) => {
    const application = await store(folder, addApplication(APP));
    const runWith = async (model: string) => {
      const run = await store(folder, startRun(application, "codex"));
      const agent = { account: null, accountName: null, model, effort: null, serviceTier: null };
      await store(folder, addRunEvent(run, { kind: "agentUsed", ...agent }));
      return run;
    };
    const signedOut = await runWith("signed-out");
    await store(folder, endRun(signedOut, "failed", { kind: "ended", reason: "signedOut" }));
    // The person goes on without it, and what they decide is kept on the last run.
    const approved = { kind: "tailorApproved" as const, kept: [], file: "cv.pdf", at: AT };
    await store(folder, keepDecision(application, approved));
    const asks = await runWith("asks-provider");
    await store(folder, endRun(asks, "failed", { kind: "provider", provider: "Example" }));
    // It worked before it was signed out.
    const worked = await runWith("signed-out-later");
    await store(folder, addRunEvent(worked, { kind: "agent", text: "I read the posting." }));
    await store(folder, endRun(worked, "failed", { kind: "ended", reason: "signedOut" }));
    const failed = await runWith("failed");
    await store(folder, endRun(failed, "failed", { kind: "ended", reason: "codexError" }));
    const asking = await runWith("asked");
    await store(folder, startHelperRun(asking, { harness: "codex", task: TASK }));
    assert.deepEqual(
      (await store(folder, workedOn(application))).map(({ agent }) => agent.model),
      ["signed-out-later", "failed", "asked"],
    );
  }));
