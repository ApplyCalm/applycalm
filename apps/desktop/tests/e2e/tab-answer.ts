import assert from "node:assert/strict";
import type { WebContents } from "electron";
import { answerQuestion } from "@applycalm/core/questions";
import { dueByAnswers } from "@applycalm/core/fit";
import { endedEarly, runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";

const ask = { name: "ac_ask_user", arguments: { question: "Why Orchard Lane?" } };

function askingHarness() {
  const asked = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const tasks: string[] = [];
  const harness = () => {
    const first = tasks.length === 0;
    const released = async () => {
      if (!first) return;
      asked.resolve();
      await finish.promise;
    };
    return fakeHarness(first ? [ask] : [], { released }, async (task) => {
      tasks.push(task);
    });
  };
  return { asked, finish, tasks, harness };
}

async function askingTurn(page: WebContents, folder: string, failRefresh: boolean) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const agent = askingHarness();
  const lookup = Promise.withResolvers<void>();
  const resumed = Promise.withResolvers<void>();
  const failure = new Error("Cannot refresh after saving the answer");
  const failures: unknown[] = [];
  let delay = false;
  const jobs = jobRuns({
    folder,
    runs: folder,
    tab: () => page,
    playbooks: [],
    appLanguage: () => "en",
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    harness: agent.harness,
    workspace: async (effect) => {
      // Hold only the handoff read. The harness can still finish and save its run.
      if (delay) {
        delay = false;
        await lookup.promise;
      }
      return workspace(effect);
    },
    changed: (id) => {
      if (jobs.working(id)) return;
      if (agent.tasks.length === 2) resumed.resolve();
      if (failRefresh && failures.length === 0 && agent.tasks.length === 1) throw failure;
    },
    cleanupFailed: (error) => failures.push(error),
    takeFailed: (error) => assert.fail(String(error)),
  });
  const take = () => {
    delay = true;
    const taking = jobs.takeControl();
    assert.equal(delay, false);
    return taking;
  };
  return {
    jobs,
    application,
    workspace,
    ...agent,
    lookup,
    resumed,
    take,
    failures,
    failure,
  };
}

export async function takeAfterAnswer(page: WebContents, folder: string, failRefresh: boolean) {
  const turn = await askingTurn(page, folder, failRefresh);
  const { jobs, application, workspace, finish, lookup } = turn;
  const filling = jobs.goOn(application, LINK);
  try {
    await Promise.race([turn.asked.promise, filling]);
    await workspace(
      answerQuestion(application, { number: 1, text: "I grow apples.", save: false }),
    );
    const taking = turn.take();
    assert.ok(jobs.personDrives());
    finish.resolve();
    await filling;
    lookup.resolve();
    await taking;
    assert.deepEqual(turn.failures, failRefresh ? [turn.failure] : []);
    assert.equal(
      turn.tasks.length,
      1,
      "Take control must prevent the answer from restarting the fill",
    );
    assert.equal(await workspace(dueByAnswers(application)), "fill");
    const original = (await workspace(runsOf(application))).at(-1);
    assert.ok(original);
    assert.equal(original.state, "ended");
    assert.equal(endedEarly(original), false);
    await jobs.handBack(application, async () => ({
      link: LINK,
      current: jobs.stillCurrent(application),
    }));
    await turn.resumed.promise;
    assert.equal(turn.tasks.length, 2);
    assert.match(turn.tasks[1] ?? "", /I grow apples/);
    assert.equal(jobs.browserActivity(), "idle");
  } finally {
    finish.resolve();
    lookup.resolve();
    await jobs.quit();
    await filling;
  }
}
