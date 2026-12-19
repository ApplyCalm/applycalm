import assert from "node:assert/strict";
import { once } from "node:events";
import { join } from "node:path";
import { BrowserWindow, type WebContents } from "electron";
import { startFromWords } from "@applycalm/core/messages";
import { listApplications } from "@applycalm/core/applications";
import { answerQuestion } from "@applycalm/core/questions";
import { dueByAnswers } from "@applycalm/core/fit";
import { endedEarly, runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobRuns } from "../../src/main/job-run.ts";
import { requestOrder } from "../../src/main/job-request-order.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";

const ask = { name: "ac_ask_user", arguments: { question: "Why Orchard Lane?" } };

function askingHarness(fail: boolean) {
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
    const ended = fail && first ? "failed" : "completed";
    return fakeHarness(first ? [ask] : [], { released, ended }, async (task) => {
      tasks.push(task);
    });
  };
  return { asked, finish, tasks, harness };
}

function pauseWorkspace() {
  const held = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let delay: "now" | "cleanup" | undefined;
  return {
    release,
    pause: (when: "now" | "cleanup") => {
      delay = when;
      return held.promise;
    },
    pending: () => delay !== undefined,
    wait: (working: boolean) => {
      if (delay !== "now" && !(delay === "cleanup" && !working)) return undefined;
      delay = undefined;
      held.resolve();
      return release.promise;
    },
  };
}

async function askingTurn(page: WebContents, folder: string, failRefresh: boolean, fail = false) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const agent = askingHarness(fail);
  const pause = pauseWorkspace();
  const idle = Promise.withResolvers<void>();
  const finishing: number[] = [];
  const refreshed: number[] = [];
  const handBack = { started: false };
  const failure = new Error("Cannot refresh after the fill ends");
  const failures: unknown[] = [];
  const jobs = jobRuns({
    folder,
    runs: folder,
    tab: () => page,
    playbooks: [],
    appLanguage: () => "en",
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    harness: agent.harness,
    workspace: async (effect) => {
      const held = pause.wait(jobs.working(application));
      if (held) await held;
      return workspace(effect);
    },
    changed: (id) => {
      if (!jobs.working(id) && jobs.browserActivity() !== "idle" && agent.tasks.length === 2)
        finishing.push(id);
      if (jobs.activity(id).working) return;
      if (handBack.started) idle.resolve();
      if (agent.tasks.length !== 1) return;
      refreshed.push(id);
      if (failRefresh && refreshed.length === 1) throw failure;
    },
    cleanupFailed: (error) => failures.push(error),
    takeFailed: (error) => assert.fail(String(error)),
  });
  const checks = { idle, failures, failure, finishing, handBack, refreshed };
  return { jobs, application, workspace, ...agent, ...checks, ...pause };
}

async function takeAfterAnswer(page: WebContents, folder: string, failRefresh: boolean) {
  const turn = await askingTurn(page, folder, failRefresh);
  const { jobs, application, workspace } = turn;
  const filling = jobs.goOn(application, LINK);
  try {
    await Promise.race([turn.asked.promise, filling]);
    await workspace(
      answerQuestion(application, { number: 1, text: "I grow apples.", save: false }),
    );
    const held = turn.pause("now");
    const taking = jobs.takeControl();
    try {
      assert.ok(!turn.pending());
      await held;
      assert.ok(jobs.personDrives());
      turn.finish.resolve();
      await filling;
    } finally {
      turn.release.resolve();
      await taking;
    }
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
    turn.handBack.started = true;
    await jobs.handBack(application, async () => ({
      link: LINK,
      current: jobs.stillCurrent(application),
    }));
    if (jobs.activity(application).working) await turn.idle.promise;
    assert.equal(turn.tasks.length, 2);
    assert.match(turn.tasks[1] ?? "", /I grow apples/);
    assert.deepEqual(
      turn.finishing,
      [],
      "Hand back should release the completed fill before notifying the page",
    );
    assert.equal(jobs.browserActivity(), "idle");
  } finally {
    turn.finish.resolve();
    await jobs.quit();
    await filling;
  }
}

async function inputDuringSave(page: WebContents, folder: string, input: string) {
  const turn = await askingTurn(page, folder, input === "lateStop");
  const { jobs, application, workspace } = turn;
  const filling = jobs.goOn(application, LINK);
  try {
    await Promise.race([turn.asked.promise, filling]);
    const active = jobs.browserActivity();
    assert.ok(typeof active === "object");
    await workspace(
      answerQuestion(application, { number: 1, text: "I grow apples.", save: false }),
    );
    const cleanup = ["mouse", "lateStop", "switch", "stale"].includes(input);
    const held = turn.pause(cleanup ? "cleanup" : "now");
    turn.finish.resolve();
    await Promise.race([held, filling]);
    assert.equal(jobs.working(application), !cleanup);
    assert.equal(jobs.activity(application).turnId, active.turnId);
    assert.deepEqual(jobs.browserActivity(), active);
    if (!cleanup)
      assert.equal(jobs.heldFor(page.id), undefined, "the finished run cannot hold a new form");
    if (input === "switch") {
      const other = await workspace(startFromWords("Birch Mill, support engineer"));
      await jobs.goOn(other, null);
      assert.match(turn.tasks[1] ?? "", /Birch Mill/);
    }
    if (input === "stale") await jobs.takeControl({ ...active, turnId: active.turnId - 1 });
    if (input === "stop") await requestOrder(jobs, new Map()).stop(active);
    if (input === "lateStop")
      await assert.rejects(requestOrder(jobs, new Map()).stop(active), turn.failure);
    if (input === "button") await jobs.takeControl(active);
    if (input === "bar") await jobs.takeControl();
    if (input === "mouse") {
      const clicked = once(page, "before-mouse-event");
      page.sendInputEvent({ type: "mouseDown", x: 5, y: 5, button: "left", clickCount: 1 });
      await clicked;
      page.sendInputEvent({ type: "mouseUp", x: 5, y: 5, button: "left", clickCount: 1 });
    }
    if (input === "key") {
      const pressed = once(page, "before-input-event");
      page.sendInputEvent({ type: "keyDown", keyCode: "a" });
      await pressed;
      page.sendInputEvent({ type: "keyUp", keyCode: "a" });
    }
    assert.equal(jobs.personDrives(), input !== "stale");
    turn.release.resolve();
    await filling;
    if (input === "stale") assert.match(turn.tasks[1] ?? "", /I grow apples/);
    assert.equal(jobs.browserActivity(), "idle");
    if (input === "lateStop") assert.deepEqual(turn.refreshed, [application, application]);
    assert.deepEqual(turn.failures, []);
    assert.equal(await workspace(dueByAnswers(application)), "fill");
    return turn.tasks.length;
  } finally {
    turn.release.resolve();
    turn.finish.resolve();
    await jobs.quit();
    await filling;
  }
}

async function stopSearch(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const application = await workspace(startFromWords("Orchard Lane, support engineer"));
  let launches = 0;
  let saving = false;
  let stopped: Promise<void> | undefined;
  const jobs = jobRuns({
    folder,
    runs: folder,
    tab: () => page,
    playbooks: [],
    appLanguage: () => "en",
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    harness: () => {
      launches += 1;
      return fakeHarness([], {
        finds: [[LINK]],
        says: LINK,
        released: async () => {
          saving = true;
        },
      });
    },
    workspace,
    changed: () => {
      // Search announces the saved link before it writes the run's end.
      if (saving && !stopped && jobs.working(application)) stopped = jobs.stop(application);
    },
    takeFailed: (error) => assert.fail(String(error)),
    cleanupFailed: (error) => assert.fail(String(error)),
  });
  try {
    await jobs.goOn(application, null);
    assert.ok(stopped);
    await stopped;
    assert.equal(jobs.anyWorking(), false);
    const events = (await workspace(runsOf(application))).at(-1)?.events;
    assert.ok(events?.some((event) => event.kind === "step" && event.step === "foundJob"));
    const note = events?.at(-1);
    assert.equal(note?.kind === "ended" && note.reason, "byPerson");
    assert.equal((await workspace(listApplications))[0]?.sourceUrl, LINK);
    return launches;
  } finally {
    await jobs.quit();
  }
}

async function failedFill(page: WebContents, folder: string) {
  const turn = await askingTurn(page, folder, false, true);
  const { jobs, application } = turn;
  const filling = jobs.goOn(application, LINK);
  try {
    await Promise.race([turn.asked.promise, filling]);
    await turn.workspace(
      answerQuestion(application, { number: 1, text: "I grow apples.", save: false }),
    );
    const held = turn.pause("cleanup");
    turn.finish.resolve();
    await Promise.race([held, filling]);
    assert.equal(jobs.activity(application).working, false, "a failed fill must allow Try again");
    await jobs.goOn(application, LINK);
    assert.equal(turn.tasks.length, 2);
  } finally {
    turn.release.resolve();
    turn.finish.resolve();
    await jobs.quit();
    await filling;
  }
}

export async function stopWhileEnding(page: WebContents, folder: string) {
  await takeAfterAnswer(page, join(folder, "answer-refresh"), true);
  await takeAfterAnswer(page, join(folder, "answer"), false);
  await failedFill(page, join(folder, "failed"));
  const launches: Record<string, number> = {
    search: await stopSearch(page, join(folder, "search")),
  };
  for (const input of ["stop", "button", "bar", "key", "mouse", "lateStop", "switch", "stale"]) {
    // Each job manager keeps its page reader until its window closes.
    const window = new BrowserWindow({ show: false, webPreferences: { partition: input } });
    try {
      await window.webContents.loadURL("about:blank");
      launches[input] = await inputDuringSave(window.webContents, join(folder, input), input);
    } finally {
      window.destroy();
    }
  }
  assert.deepEqual(launches, {
    search: 1,
    stop: 1,
    button: 1,
    bar: 1,
    key: 1,
    mouse: 1,
    lateStop: 1,
    switch: 2,
    stale: 2,
  });
}
