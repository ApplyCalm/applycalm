// End-to-end storage + fake-harness tests for helper runner lifecycle (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import {
  helperRunStatus,
  helpersOf,
  readHandoverBrief,
  stopChildRuns,
} from "@applycalm/core/helpers";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { heardCleaning, runnerIn, statesIn, withHelperWorkspace } from "./job-helpers-setup.ts";

void test("OpenCode helpers stay with the parent harness and record its name", () =>
  withHelperWorkspace(
    "applycalm-opencode-helpers",
    async (at) => {
      const { workspace, parentRun } = at;
      const runner = runnerIn(at, {
        harness: () => fakeHarness([], { says: "Reviewed" }),
        harnessId: "opencode",
        providers: undefined,
      });
      try {
        for (const input of [{ task: "Review" }, { task: "Check", harness: "opencode" }]) {
          const started = await runner.delegate(input);
          assert.ok(started.ok);
          const recorded = await workspace(helperRunStatus(parentRun, started.taskId));
          assert.equal(recorded.harness, "opencode");
        }
        assert.equal((await runner.delegate({ task: "Review", harness: "codex" })).ok, false);
      } finally {
        await runner.stop();
      }
    },
    "opencode",
  ));

void test("createHelperRunner runs a read-only helper, refuses unsupported harness/model, and saves brief", () =>
  withHelperWorkspace("applycalm-job-helpers", async (at) => {
    const { workspace } = at;
    const ended = new AbortController();
    let seenTask = "";
    const settled = Promise.withResolvers<void>();
    const runner = runnerIn(at, {
      harness: () =>
        fakeHarness(
          [{ name: "ac_profile_get", arguments: {} }],
          { says: "Profile confirms 5 years of accessible UI work." },
          async (task) => {
            seenTask = task;
          },
        ),
      ended: ended.signal,
      onChanged: settled.resolve,
    });

    assert.equal((await runner.delegate({ task: "Review CV", harness: "other" })).ok, false);
    assert.equal((await runner.delegate({ task: "Review CV", model: "gpt-5-pro" })).ok, false);
    const started = await runner.delegate({
      task: "Verify years of UI experience against profile.",
    });
    assert.equal(started.ok, true);
    if (!started.ok) return;

    await settled.promise;
    const done = await runner.status(started.taskId);
    assert.equal(done.ok, true);
    if (!done.ok) return;
    assert.equal(done.status, "ended");
    assert.equal(done.result, "Profile confirms 5 years of accessible UI work.");
    assert.ok(seenTask.includes("Harbor Grid"));

    const brief = await workspace(readHandoverBrief(started.taskId));
    assert.equal(brief?.company, "Harbor Grid");
  }));

void test("non-completed helper turn status is stored as failed without partial output", () =>
  withHelperWorkspace("applycalm-job-helpers-fail", async (at) => {
    const ended = new AbortController();
    const settled = Promise.withResolvers<void>();
    const runner = runnerIn(at, {
      harness: () => fakeHarness([], { says: "partial output", ended: "failed" }),
      ended: ended.signal,
      onChanged: settled.resolve,
    });
    const started = await runner.delegate({ task: "Check gaps" });
    assert.equal(started.ok, true);
    if (!started.ok) return;
    await settled.promise;
    const status = await runner.status(started.taskId);
    assert.equal(status.ok, true);
    if (!status.ok) return;
    assert.equal(status.status, "failed");
    assert.equal(status.result, null);
  }));

void test("aborting the parent turn and calling stop drains in-flight helpers cleanly", () =>
  withHelperWorkspace("applycalm-job-helpers-abort", async (at) => {
    const { workspace, parentRun } = at;
    const ended = new AbortController();
    const runner = runnerIn(at, { ended: ended.signal });

    const started = await runner.delegate({ task: "Slow review task" });
    assert.equal(started.ok, true);
    if (!started.ok) return;

    ended.abort();
    await runner.stop();
    await workspace(stopChildRuns(parentRun, "stopped"));

    const status = await runner.status(started.taskId);
    assert.equal(status.ok, true);
    if (!status.ok) return;
    assert.equal(status.status, "ended");
    assert.equal((await runner.delegate({ task: "Too late" })).ok, false);
  }));

void test("the person's stop ends one helper alone, and the agent that asked hears who stopped it", () =>
  withHelperWorkspace("applycalm-job-helpers-stop-one", async (at) => {
    const { workspace, app } = at;
    let changes = 0;
    const runner = runnerIn(at, {
      onChanged: () => {
        changes += 1;
      },
    });
    try {
      const first = await runner.delegate({ task: "Check the gaps." });
      const second = await runner.delegate({ task: "Compare the roles." });
      assert.ok(first.ok && second.ok);
      const working = await workspace(helpersOf(app));
      assert.deepEqual(
        working.map(({ task, state }) => [task, state]),
        [
          ["Check the gaps.", "working"],
          ["Compare the roles.", "working"],
        ],
      );

      await runner.stopOne(first.taskId);
      const stopped = await workspace(helpersOf(app));
      assert.deepEqual(
        stopped.map(({ state }) => state),
        ["byPerson", "working"],
      );
      assert.equal(changes, 1, "the page hears that it ended");
      const heard = await runner.status(first.taskId);
      assert.ok(heard.ok);
      assert.equal(heard.status, "ended");
      assert.match(heard.result ?? "", /The person stopped this helper/);
      // A second press, or one on a helper of another turn, changes nothing.
      await runner.stopOne(first.taskId);
      await runner.stopOne(first.taskId + 100);
      // The turn goes on, so it can still ask for help.
      assert.equal((await runner.delegate({ task: "Read the skills." })).ok, true);
    } finally {
      await runner.stop();
    }
    const over = await workspace(helpersOf(app));
    assert.deepEqual(
      over.map(({ state }) => state),
      ["byPerson", "turnEnded", "turnEnded"],
    );
  }));

const refuseStop = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TRIGGER refuse_stop BEFORE UPDATE ON agent_runs
              BEGIN SELECT RAISE(ABORT, 'Cannot save the stop'); END`;
});
const allowStop = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TRIGGER refuse_stop`;
});

void test("a Stop the app could not save fails for the person, ends the helper, and a second one saves it", () =>
  withHelperWorkspace("applycalm-job-helpers-unsaved-stop", async (at) => {
    const { runsDir, workspace, app } = at;
    let changes = 0;
    const runner = runnerIn(at, {
      onChanged: () => {
        changes += 1;
      },
    });
    try {
      const helper = await runner.delegate({ task: "Check the gaps." });
      assert.ok(helper.ok);
      await workspace(refuseStop);
      await assert.rejects(runner.stopOne(helper.taskId));
      assert.deepEqual(readdirSync(runsDir), [], "the helper ended and left no folder");
      assert.equal(changes, 1);
      await assert.rejects(runner.stopOne(helper.taskId), "it is still not saved");
      assert.deepEqual(await statesIn(workspace, app), ["working"]);

      await workspace(allowStop);
      await runner.stopOne(helper.taskId);
      assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
      assert.equal(changes, 2, "the page hears that it is stopped");
    } finally {
      await runner.stop();
    }
  }));

void test("a Stop on a helper whose own end was not saved keeps that the person stopped it", () =>
  withHelperWorkspace("applycalm-job-helpers-unsaved-end", async (at) => {
    const { workspace, app } = at;
    const over = Promise.withResolvers<void>();
    const runner = runnerIn(at, {
      harness: () => fakeHarness([], { says: "Reviewed" }, () => workspace(refuseStop)),
      onChanged: over.resolve,
    });
    try {
      const helper = await runner.delegate({ task: "Check the gaps." });
      assert.ok(helper.ok);
      await over.promise;
      assert.deepEqual(await statesIn(workspace, app), ["working"]);
      await assert.rejects(runner.stopOne(helper.taskId), "it is still not saved");

      await workspace(allowStop);
      await runner.stopOne(helper.taskId);
      assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
    } finally {
      await runner.stop();
    }
  }));

void test("a Stop reaches its helper while another one is still starting", () =>
  withHelperWorkspace("applycalm-job-helpers-stop-beside", async (at) => {
    const [asked, reads, held] = [
      Promise.withResolvers<void>(),
      Promise.withResolvers<void>(),
      Promise.withResolvers<void>(),
    ];
    let holds = false;
    let started = 0;
    const runner = runnerIn(at, {
      workspace: async (effect) => {
        if (holds) await held.promise;
        return at.workspace(effect);
      },
      harness: () => {
        started += 1;
        return fakeHarness([], { waits: true });
      },
      providers: {
        read: async () => {
          asked.resolve();
          await reads.promise;
          return undefined;
        },
      },
    });
    try {
      const first = await runner.delegate({ task: "Check the gaps." });
      assert.ok(first.ok);
      await asked.promise;
      holds = true;
      const second = runner.delegate({ task: "Compare the roles." });
      const pressed = runner.stopOne(first.taskId);
      reads.resolve();
      // The first helper's read answers before the second one is kept.
      await setImmediate();
      assert.equal(started, 0);
      held.resolve();
      await Promise.all([pressed, second]);
      assert.deepEqual(await statesIn(at.workspace, at.app), ["byPerson", "working"]);
    } finally {
      held.resolve();
      await runner.stop();
    }
  }));

void test("a Stop pressed while a helper is still starting holds, and the helper does no work", () =>
  withHelperWorkspace("applycalm-job-helpers-early-stop", async (at) => {
    const { workspace, app, parentRun } = at;
    let worked = 0;
    const runner = runnerIn(at, {
      harness: () =>
        fakeHarness([], { waits: true }, async () => {
          worked += 1;
        }),
    });
    try {
      const starting = runner.delegate({ task: "Check the gaps." });
      // The parent is the only run, so the helper's is the next one.
      await runner.stopOne(parentRun + 1);
      assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
      const started = await starting;
      assert.ok(started.ok);
      const heard = await runner.status(started.taskId);
      assert.ok(heard.ok);
      assert.match(heard.result ?? "", /The person stopped this helper/);
      assert.equal(worked, 0);
    } finally {
      await runner.stop();
    }
  }));

void test("a Stop on one of two helpers that are starting holds, though the other takes longer", () =>
  withHelperWorkspace("applycalm-job-helpers-stop-first", async (at) => {
    const held = Promise.withResolvers<void>();
    const first = Promise.withResolvers<string>();
    let calls = 0;
    const runner = runnerIn(at, {
      workspace: async (effect) => {
        calls += 1;
        // Each helper's first call goes out as it is asked, so the second call is the other one's.
        if (calls === 2) await held.promise;
        return at.workspace(effect);
      },
      harness: () => {
        first.resolve("its AI started");
        return fakeHarness([], { waits: true });
      },
      onChanged: () => first.resolve("over"),
    });
    try {
      const starting = ["Check the gaps.", "Compare the roles."].map((task) =>
        runner.delegate({ task }),
      );
      const pressed = runner.stopOne(at.parentRun + 1);
      assert.equal(await first.promise, "over");
      assert.deepEqual(await statesIn(at.workspace, at.app), ["byPerson"]);
      held.resolve();
      await Promise.all([pressed, ...starting]);
      assert.deepEqual(await statesIn(at.workspace, at.app), ["byPerson", "working"]);
    } finally {
      held.resolve();
      await runner.stop();
    }
  }));

void test("a helper its turn ended while starting makes no folder and starts no AI", () =>
  withHelperWorkspace("applycalm-job-helpers-late-start", async (at) => {
    const { runsDir, workspace, app } = at;
    const runner = runnerIn(at, {
      harness: () => assert.fail("The helper's AI started"),
      providers: { read: () => assert.fail("The helper read where its text goes") },
    });
    const before = statSync(runsDir, { bigint: true }).mtimeNs;
    const starting = runner.delegate({ task: "Check the gaps." });
    await runner.stop();
    await starting;
    assert.deepEqual(await statesIn(workspace, app), ["turnEnded"]);
    assert.equal(statSync(runsDir, { bigint: true }).mtimeNs, before);
  }));

void test("a Stop pressed while the app reads where the text goes starts no AI", () =>
  withHelperWorkspace("applycalm-job-helpers-stop-read", async (at) => {
    const { workspace, app, parentRun } = at;
    let started = 0;
    const pressed = Promise.withResolvers<void>();
    const read = async () => {
      pressed.resolve(runner.stopOne(parentRun + 1));
      // The press reaches the helper before the read answers.
      await setImmediate();
      return undefined;
    };
    const runner = runnerIn(at, {
      harness: () => {
        started += 1;
        return fakeHarness([], { waits: true });
      },
      providers: { read },
    });
    await runner.delegate({ task: "Check the gaps." });
    await pressed.promise;
    assert.equal(started, 0);
    assert.deepEqual(await statesIn(workspace, app), ["byPerson"]);
  }));

void test("a helper out of time and one whose AI failed each keep why", () =>
  withHelperWorkspace("applycalm-job-helpers-why", async (at) => {
    const { workspace, app } = at;
    const whyOf = async (harness: ReturnType<typeof fakeHarness>, deadlineMs?: number) => {
      const over = Promise.withResolvers<void>();
      const runner = runnerIn(at, {
        harness: () => harness,
        onChanged: over.resolve,
        ...(deadlineMs === undefined ? {} : { deadlineMs }),
      });
      await runner.delegate({ task: "Check the gaps." });
      await over.promise;
      const helper = (await workspace(helpersOf(app))).at(-1);
      return [helper?.state, helper?.why];
    };
    assert.deepEqual(await whyOf(fakeHarness([], { waits: true }), 1), ["failed", "outOfTime"]);
    const failing = fakeHarness([], { says: "Partly done", ended: "failed" });
    assert.deepEqual(await whyOf(failing), ["failed", "noAnswer"]);
  }));

void test("a helper at work as the app quits is kept as cut off by it, and the person's Stop still wins", () =>
  withHelperWorkspace("applycalm-job-helpers-quit", async (at) => {
    const { workspace, app } = at;
    let quits = false;
    const runner = runnerIn(at, { quitting: () => quits });
    const first = await runner.delegate({ task: "Check the gaps." });
    await runner.delegate({ task: "Compare the roles." });
    assert.ok(first.ok);
    quits = true;
    await runner.stopOne(first.taskId);
    await runner.stop();
    assert.deepEqual(await statesIn(workspace, app), ["byPerson", "appClosed"]);
  }));

void test("a turn that ends while its helper cleans up leaves the helper's own end as it was", () =>
  withHelperWorkspace("applycalm-job-helpers-clean-up", async (at) => {
    const { runsDir, workspace, app, parentRun } = at;
    const endOf = async (end: FakeEnd) => {
      const turn = new AbortController();
      const cleaning = Promise.withResolvers<number>();
      const harness = heardCleaning(end, () => {
        turn.abort();
        cleaning.resolve(readdirSync(runsDir).length);
      });
      const runner = runnerIn(at, { ended: turn.signal, harness: () => harness });
      const helper = await runner.delegate({ task: "Check the gaps." });
      assert.ok(helper.ok);
      assert.equal(await cleaning.promise, 1, "the turn ended before the clean-up was over");
      await runner.stop();
      assert.deepEqual(readdirSync(runsDir), []);
      const { result } = await workspace(helperRunStatus(parentRun, helper.taskId));
      return [(await statesIn(workspace, app)).at(-1), result];
    };
    assert.deepEqual(await endOf({ says: "Reviewed" }), ["finished", "Reviewed"]);
    assert.deepEqual(await endOf({ ended: "failed" }), ["failed", null]);
  }));
