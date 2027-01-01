// Which agent a helper runs on, and the person's yes before a provider gets anything through one
// (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { test } from "node:test";
import { endHelperRun, helperRunStatus, helpersOf, startHelperRun } from "@applycalm/core/helpers";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import type { HelperRunnerOptions } from "../../src/main/job-helpers.ts";
import { harnessOf, type RunAgent } from "../../src/main/run-agent.ts";
import { agentWith, runnerIn, statesIn, withHelperWorkspace } from "./job-helpers-setup.ts";

const MODEL = "mistral/made-up-model";
const CLAUDE = agentWith({ cliModel: "claude/opus", model: "claude/opus", effort: "high" });
const GROK = agentWith({ cliModel: "grok/two", model: "grok/two" });

void test("OpenCode helpers stay with the parent harness and record its name", () =>
  withHelperWorkspace(
    "applycalm-opencode-helpers",
    async (at) => {
      const { workspace, parentRun, app } = at;
      const runner = runnerIn(at, {
        harness: () => fakeHarness([], { says: "Reviewed" }),
        agent: agentWith({ model: MODEL, openCode: { source: "direct", model: MODEL } }),
      });
      try {
        const started = await runner.delegate({ task: "Review" });
        assert.ok(started.ok);
        const recorded = await workspace(helperRunStatus(parentRun, started.taskId));
        assert.equal(recorded.harness, "opencode");
        assert.equal(recorded.modelLabel, MODEL);
        // The feed and the record name the agent that did the work.
        const inFeed = await workspace(helpersOf(app));
        assert.deepEqual(
          inFeed.map(({ agent }) => [agent?.openCode, agent?.model]),
          [[true, MODEL]],
        );
      } finally {
        await runner.stop();
      }
    },
    "opencode",
  ));

/** A runner whose helpers run on the harness they name, and the agents its helpers ran on. */
function asking(at: Parameters<typeof runnerIn>[0], change: Partial<HelperRunnerOptions> = {}) {
  const ran: RunAgent[] = [];
  const heard = new EventEmitter();
  const runner = runnerIn(at, {
    target: async ({ harness }) =>
      harness === "claude" ? CLAUDE : harness === "grok" ? GROK : agentWith(),
    harness: (agent) => {
      ran.push(agent);
      heard.emit("ran");
      return fakeHarness([], { waits: true });
    },
    patienceMs: 0,
    ...change,
  });
  /** The harnesses of the first `count` helpers that started. */
  const started = async (count: number) => {
    while (ran.length < count) await once(heard, "ran");
    return ran.map(harnessOf);
  };
  return { runner, ran, started };
}

void test("a helper on a new provider waits for the person's yes, which then holds for the application", () =>
  withHelperWorkspace("applycalm-helper-yes", async (at) => {
    const { workspace, app } = at;
    const { runner, ran, started } = asking(at);
    try {
      const first = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
      const beside = await runner.delegate({ task: "Compare the roles.", harness: "claude" });
      const other = await runner.delegate({ task: "Read the skills.", harness: "grok" });
      assert.ok(first.ok && beside.ok && other.ok);
      assert.equal(first.status, "waitingForPerson");
      const waits = await runner.status(first.taskId);
      assert.ok(waits.ok);
      assert.deepEqual([waits.status, waits.result], ["waitingForPerson", null]);
      assert.deepEqual(await statesIn(workspace, app), ["asking", "asking", "asking"]);
      assert.equal(ran.length, 0, "no AI started before the yes");

      await runner.answer(first.taskId, true);
      assert.deepEqual(await statesIn(workspace, app), ["working", "working", "asking"]);
      const later = await runner.delegate({ task: "Read the skills again.", harness: "claude" });
      assert.ok(later.ok);
      assert.equal(later.status, "working");
      // A second press changes nothing.
      await runner.answer(first.taskId, true);
      await runner.answer(first.taskId, false);
      assert.deepEqual(await statesIn(workspace, app), ["working", "working", "asking", "working"]);
      assert.deepEqual(await started(3), ["claude", "claude", "claude"]);
    } finally {
      await runner.stop();
    }
    // The yes holds for the application's next turn as well.
    const next = asking(at);
    const again = await next.runner.delegate({ task: "Once more.", harness: "claude" });
    assert.ok(again.ok);
    assert.equal(again.status, "working");
    await next.runner.stop();
  }));

void test("a no ends every helper that asked for that provider, starts no AI and holds for the turn", () =>
  withHelperWorkspace("applycalm-helper-no", async (at) => {
    const { workspace, app } = at;
    const { runner, started } = asking(at);
    const first = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
    await runner.delegate({ task: "Compare the roles.", harness: "claude" });
    assert.ok(first.ok);
    await runner.answer(first.taskId, false);
    assert.deepEqual(await statesIn(workspace, app), ["declined", "declined"]);
    const heard = await runner.status(first.taskId);
    assert.ok(heard.ok);
    assert.equal(heard.status, "ended");
    assert.match(heard.result ?? "", /The person said no/);
    const again = await runner.delegate({ task: "Check again.", harness: "claude" });
    assert.ok(!again.ok);
    assert.match(again.message, /The person said no/);
    const own = await runner.delegate({ task: "Check with your own." });
    assert.ok(own.ok);
    assert.equal(own.status, "working");
    assert.deepEqual(await started(1), ["codex"]);
    await runner.stop();
  }));

void test("a provider that already worked on the application needs no new yes", () =>
  withHelperWorkspace("applycalm-helper-known", async (at) => {
    const used = { account: null, accountName: null, model: "claude/haiku", effort: null };
    const known = {
      kind: "agentUsed" as const,
      cli: "claude" as const,
      ...used,
      serviceTier: null,
    };
    await at.workspace(addRunEvent(at.parentRun, known));
    const { runner } = asking(at);
    const started = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
    await runner.stop();
    assert.ok(started.ok);
    assert.equal(started.status, "working");
  }));

void test("a provider whose AI never started on the application still needs the yes", () =>
  withHelperWorkspace("applycalm-helper-never-ran", async (at) => {
    const { workspace, app } = at;
    const used = { account: null, accountName: null, effort: null, serviceTier: null };
    const earlier = await workspace(startRun(app, "claude"));
    const agent = { kind: "agentUsed" as const, cli: "claude" as const, ...used };
    await workspace(addRunEvent(earlier, { ...agent, model: "claude/haiku" }));
    await workspace(endRun(earlier, "failed", { kind: "ended", reason: "cliSignedOut" }));
    const { runner, ran } = asking(at);
    const started = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
    await runner.stop();
    assert.ok(started.ok);
    assert.equal(started.status, "waitingForPerson");
    assert.equal(ran.length, 0);
  }));

void test("a helper asked for just as the person answers another takes the same answer", async () => {
  for (const [allow, state] of [
    [true, "working"],
    [false, "declined"],
  ] as const)
    await withHelperWorkspace("applycalm-helper-race", async (at) => {
      const { workspace, app } = at;
      let read: (() => void) | undefined;
      const { runner } = asking(at, {
        workspace: async (effect) => {
          const result = await workspace(effect);
          read?.();
          return result;
        },
      });
      const first = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
      assert.ok(first.ok);
      const answered = Promise.withResolvers<void>();
      // The second helper has just read that nobody said yes, and is not kept yet.
      read = () => {
        read = undefined;
        answered.resolve(runner.answer(first.taskId, allow));
      };
      await runner.delegate({ task: "Compare the roles.", harness: "claude" });
      await answered.promise;
      assert.deepEqual(await statesIn(workspace, app), [state, state]);
      await runner.stop();
    });
});

void test("a Stop and the turn's end each end a helper that waits for a yes, and a late yes starts nothing", () =>
  withHelperWorkspace("applycalm-helper-asked-stop", async (at) => {
    const { workspace, app } = at;
    const { runner, ran } = asking(at);
    const stopped = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
    const left = await runner.delegate({ task: "Compare the roles.", harness: "claude" });
    assert.ok(stopped.ok && left.ok);
    await runner.stopOne(stopped.taskId);
    assert.deepEqual(await statesIn(workspace, app), ["byPerson", "asking"]);
    await runner.stop();
    assert.deepEqual(await statesIn(workspace, app), ["byPerson", "turnEnded"]);
    await runner.answer(left.taskId, true);
    assert.deepEqual(await statesIn(workspace, app), ["byPerson", "turnEnded"]);
    assert.equal(ran.length, 0);
  }));

void test("asking how a helper stands waits a while for the person, and answers at their yes", () =>
  withHelperWorkspace("applycalm-helper-patience", async (at) => {
    const { runner } = asking(at, { patienceMs: 60_000 });
    try {
      const asked = await runner.delegate({ task: "Check the gaps.", harness: "claude" });
      assert.ok(asked.ok);
      const standing = runner.status(asked.taskId);
      await runner.answer(asked.taskId, true);
      const heard = await standing;
      assert.ok(heard.ok);
      assert.equal(heard.status, "working");
    } finally {
      await runner.stop();
    }
  }));

void test("the agent of a turn hears nothing of a helper the person asked under its run", () =>
  withHelperWorkspace("applycalm-helper-private", async (at) => {
    const asked = { harness: "grok", task: "Is it enough?", by: "person" as const };
    const { id } = await at.workspace(startHelperRun(at.parentRun, asked));
    await at.workspace(endHelperRun(id, "A private answer."));
    const { runner } = asking(at);
    assert.deepEqual(await runner.status(id), {
      ok: false,
      message: "No helper task with that id belongs to this run.",
    });
  }));

void test("a refused provider starts nothing, and the agent hears why", () =>
  withHelperWorkspace("applycalm-helper-refused", async (at) => {
    const { runner } = asking(at, { target: async () => ({ refused: "Use one of: codex." }) });
    const heard = await runner.delegate({ task: "Check the gaps.", harness: "grok" });
    assert.deepEqual(heard, { ok: false, message: "Use one of: codex." });
    assert.deepEqual(await statesIn(at.workspace, at.app), []);
  }));

void test("a helper whose provider is signed out keeps that its AI was not ready", () =>
  withHelperWorkspace("applycalm-helper-signed-out", async (at) => {
    const over = Promise.withResolvers<void>();
    const failing = Effect.fail(new CliFailure({ provider: "claude", step: "sign-in" }));
    const runner = runnerIn(at, {
      harness: () => ({ runTurn: () => failing, runSearch: () => failing }),
      onChanged: over.resolve,
    });
    await runner.delegate({ task: "Check the gaps." });
    await over.promise;
    const [helper] = await at.workspace(helpersOf(at.app));
    assert.deepEqual([helper?.state, helper?.why], ["failed", "notReady"]);
  }));
