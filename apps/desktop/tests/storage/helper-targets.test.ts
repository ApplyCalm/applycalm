// Which provider and model a helper runs on (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { helperRunStatus, helpersOf } from "@applycalm/core/helpers";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { agentWith, runnerIn, withHelperWorkspace } from "./job-helpers-setup.ts";

const MODEL = "mistral/made-up-model";

void test("OpenCode helpers stay with the parent harness and record its name", () =>
  withHelperWorkspace(
    "applycalm-opencode-helpers",
    async (at) => {
      const { workspace, parentRun, app } = at;
      const runner = runnerIn(at, {
        harness: () => fakeHarness([], { says: "Reviewed" }),
        agent: agentWith({ model: MODEL, openCode: { source: "direct", model: MODEL } }),
        providers: undefined,
      });
      try {
        for (const input of [{ task: "Review" }, { task: "Check", harness: "opencode" }]) {
          const started = await runner.delegate(input);
          assert.ok(started.ok);
          const recorded = await workspace(helperRunStatus(parentRun, started.taskId));
          assert.equal(recorded.harness, "opencode");
          assert.equal(recorded.modelLabel, MODEL);
        }
        // The feed and the record name the agent that did the work.
        for (const { agent } of await workspace(helpersOf(app)))
          assert.deepEqual([agent?.openCode, agent?.model], [true, MODEL]);
        assert.equal((await runner.delegate({ task: "Review", harness: "codex" })).ok, false);
      } finally {
        await runner.stop();
      }
    },
    "opencode",
  ));
