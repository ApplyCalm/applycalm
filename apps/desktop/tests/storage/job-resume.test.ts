// The applications the app closed on go on one after another (ROADMAP, Phase 2).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { endWorkingRuns, goesOn } from "@applycalm/core/resume";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { setSettled } from "@applycalm/core/settle";
import { setSnoozed } from "@applycalm/core/threads";
import { moveApplication } from "@applycalm/core/tracking";
import { ManagedRuntime } from "effect";
import { goingTurns } from "../../src/main/job-going.ts";
import { jobLine } from "../../src/main/job-line.ts";
import type { NextTurns } from "../../src/main/job-next.ts";
import { dueShown, resumed } from "../../src/main/job-resume.ts";
import type { AnyScope } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { LIMIT } from "./job-line-setup.ts";
import { nextOf } from "./told-turns.ts";

const folder = testFolder("job-resume");

// Made-up data only (AGENTS.md, rule 8).
const cutOffJob = (workspace: Workspace, slug: string) =>
  workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: `https://orchard-lane.example/jobs/${slug}`,
      status: "in_progress",
    }),
  ).then(async (id) => {
    await workspace(startRun(id, "codex"));
    return id;
  });

/** The app after a start, on a made-up workspace whose turns end at once. */
async function restarted(
  name: string,
  body: (app: ReturnType<typeof appOn> & { readonly workspace: Workspace }) => Promise<void>,
) {
  const at = join(folder, name);
  mkdirSync(at);
  const runtime = ManagedRuntime.make(storageLayer(at));
  const workspace: Workspace = (effect) => runtime.runPromise(effect);
  try {
    await body({ workspace, ...appOn(workspace) });
  } finally {
    await runtime.dispose();
  }
}

const takeFailed = (error: unknown) => {
  throw error;
};

function appOn(workspace: Workspace) {
  const steps: string[] = [];
  // The application whose turn last had the tab, and those whose fill drove it.
  const tab: {
    user?: number;
    queued?: (application: number) => Promise<void>;
    during?: (application: number) => Promise<void>;
  } = {};
  const control = new Map<number, unknown>();
  const runIfIdle = async (scope: AnyScope) => {
    const { application } = scope;
    await tab.queued?.(application);
    // The run starter asks so right before the turn would start (job-run.ts).
    if ("stands" in scope && !(await scope.stands())) return false;
    steps.push(`starts ${String(application)}`);
    tab.user = application;
    const run = await workspace(startRun(application, "codex"));
    await tab.during?.(application);
    await workspace(endRun(run, "ended"));
    steps.push(`ends ${String(application)}`);
    return false;
  };
  const next: NextTurns = {
    ...nextOf(folder, workspace),
    // A turn the app starts by itself never stops the person's, so it asks for an idle tab.
    runTurn: () => Promise.reject(new Error("The turn did not wait for an idle tab")),
    runIfIdle,
  };
  const resumes = resumed(
    {
      options: { workspace, takeFailed, changed: () => undefined },
      latestRun: new Map(),
      going: goingTurns(() => undefined),
      control,
      readers: { currentApplication: () => tab.user },
    },
    { next, stillCurrent: () => Object.assign(() => true, { unsent: () => true }) },
  );
  return { steps, tab, control, ...resumes };
}

const wholeTurns = (...applications: number[]) =>
  applications.flatMap((id) => [`starts ${String(id)}`, `ends ${String(id)}`]);

void test("the turns the app closed on go on one after another, without one archived meanwhile", () =>
  restarted("in-turn", async ({ workspace, steps, tab, goOnAfterRestart, kept, touched }) => {
    const first = await cutOffJob(workspace, "first");
    const archived = await cutOffJob(workspace, "archived");
    const last = await cutOffJob(workspace, "last");
    await workspace(endWorkingRuns);
    const going = await workspace(goesOn);
    assert.deepEqual(
      going.map(({ application }) => application),
      [first, archived, last],
    );
    tab.during = async (application) => {
      if (application === first) await workspace(moveApplication(archived, "archived"));
    };
    await goOnAfterRestart(going);
    assert.deepEqual(steps, wholeTurns(first, last));
    assert.equal(touched(archived), false);
    await kept(archived, moveApplication(archived, "in_progress"));
    assert.equal(touched(archived), true);
  }));

void test("once a fill has its form in the tab, no other application's turn takes the tab", () =>
  restarted("form-in-tab", async ({ workspace, steps, tab, control, goOnAfterRestart }) => {
    const filled = await cutOffJob(workspace, "filled");
    const waiting = await cutOffJob(workspace, "waiting");
    tab.during = async (application) => {
      control.set(application, { owner: "agent" });
    };
    await workspace(endWorkingRuns);
    await goOnAfterRestart(await workspace(goesOn));
    assert.deepEqual(steps, wholeTurns(filled));
    // It still goes on by a press, as its run is cut off as before.
    assert.deepEqual(
      (await workspace(goesOn)).map(({ application }) => application),
      [waiting],
    );
  }));

void test("a turn that waits to start does not once the person snoozed or settled the application", () =>
  restarted("put-aside", async ({ workspace, steps, tab, goOnAfterRestart }) => {
    const snoozed = await cutOffJob(workspace, "snoozed");
    const settled = await cutOffJob(workspace, "settled");
    const last = await cutOffJob(workspace, "last");
    const tomorrow = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
    tab.queued = async (application) => {
      if (application === snoozed) await workspace(setSnoozed(snoozed, tomorrow));
      if (application === settled) await workspace(setSettled(settled, true));
    };
    await workspace(endWorkingRuns);
    await goOnAfterRestart(await workspace(goesOn));
    assert.deepEqual(steps, wholeTurns(last));
  }));

/** The app after a start with its line, where a turn starts only while no other works. */
function linedApp(workspace: Workspace) {
  const steps: string[] = [];
  const working = new Set<number>();
  const ended = new Map<number, () => void>();
  const during = new Map<number, () => void>();
  const turn = async (application: number) => {
    if (working.size > 0) return false;
    working.add(application);
    steps.push(`starts ${String(application)}`);
    const run = await workspace(startRun(application, "codex"));
    during.get(application)?.();
    await workspace(endRun(run, "ended"));
    steps.push(`ends ${String(application)}`);
    working.delete(application);
    ended.get(application)?.();
    return false;
  };
  const line = jobLine({
    workspace,
    kept: { room: () => true, waiting: () => 0, holders: () => [] },
    changed: () => undefined,
    failed: takeFailed,
    quitting: { now: false, deleted: new Set() },
    latestRun: () => undefined,
    refused: async () => undefined,
    start: async ({ application }) => {
      await turn(application);
    },
  });
  const next: NextTurns = {
    ...nextOf(folder, workspace),
    line: line.up,
    runTurn: ({ application }) => turn(application),
    runIfIdle: ({ application }) => turn(application),
  };
  const { goOnAfterRestart } = resumed(
    {
      options: { workspace, takeFailed, changed: () => undefined },
      latestRun: new Map(),
      going: goingTurns(() => undefined),
      control: new Map(),
      readers: { currentApplication: () => undefined },
    },
    { next, stillCurrent: () => Object.assign(() => true, { unsent: () => true }), line },
  );
  /** Asks for a turn of `application`, as a message does, and answers once that turn is over. */
  const message = (application: number) => {
    const over = new Promise<void>((done) => ended.set(application, done));
    return Promise.all([
      line.up(application, {}, async () => {
        await turn(application);
      }),
      over,
    ]);
  };
  /** Waits until the line read itself after its last turn. */
  const idle = () => line.next();
  return { steps, during, goOnAfterRestart, message, idle };
}

void test(
  "a message sent as the app starts takes the place of no turn the app closed on",
  LIMIT,
  () =>
    restarted("message-first", async ({ workspace }) => {
      const first = await cutOffJob(workspace, "first");
      const last = await cutOffJob(workspace, "last");
      await workspace(endWorkingRuns);
      const early = await cutOffJob(workspace, "early");
      const meanwhile = await cutOffJob(workspace, "meanwhile");
      await workspace(endWorkingRuns);
      const { steps, during, goOnAfterRestart, message, idle } = linedApp(workspace);
      const going = (await workspace(goesOn)).slice(0, 2);
      const sent: Promise<unknown>[] = [];
      // One message comes right as the app is open, and one between the two turns.
      during.set(first, () => void sent.push(message(meanwhile)));
      const resumes = goOnAfterRestart(going);
      sent.push(message(early));
      await resumes;
      await Promise.all(sent);
      await idle();
      assert.deepEqual(steps, wholeTurns(first, last, early, meanwhile));
    }),
);

void test("an application in the line offers no Continue, and offers Continue once it leaves", () => {
  const due = { due: "job", left: true } as const;
  assert.equal(dueShown(due, false).leftOver, true);
  assert.equal(dueShown(due, true).leftOver, false);
  const waits = dueShown(due, false, "waits");
  assert.deepEqual([waits.waitsInLine, waits.leftOver, waits.turnDue], [true, false, true]);
  // The person took it out of the line, so its turn waits for them again.
  assert.equal(dueShown(due, true, "out").leftOver, true);
  assert.equal(dueShown({ due: "none", left: false }, true, "out").leftOver, false);
});

void test("an application goes on at its reset only while its wait stands and no turn is at work", () =>
  restarted("at-reset", async ({ workspace, steps, goOnAtReset }) => {
    const id = await cutOffJob(workspace, "limited");
    await workspace(endWorkingRuns);
    const atReset = { afterRun: 1, holds: async () => true };
    const one = { application: id, link: "https://orchard-lane.example/jobs/limited", atReset };
    await goOnAtReset(one, async () => false);
    assert.deepEqual(steps, []);
    // The stand-in answers `runIfIdle` alone, so a turn that stopped another one would fail here.
    await goOnAtReset(one, async () => true);
    assert.deepEqual(steps, wholeTurns(id));
  }));
