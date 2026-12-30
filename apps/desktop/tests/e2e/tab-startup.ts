import assert from "node:assert/strict";
import { once } from "node:events";
import { readdirSync } from "node:fs";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { runsOf } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Effect, Layer } from "effect";
import type { WebContents } from "electron";
import { browserActivityOf } from "../../src/main/browser-activity.ts";
import { heldBy } from "../../src/main/held-lines.ts";
import {
  type JobRunOptions,
  type JobRuns,
  jobRuns,
  nextTurnsOf,
  type TurnScope,
} from "../../src/main/job-run.ts";
import type { Current } from "../../src/main/job-run.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { watchHandBack } from "../../src/main/hand-back.ts";
import { activityOf, type Runs, sharedRuns } from "../../src/main/job-tools.ts";
import { takeControl } from "../../src/main/take-control.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { failingServer } from "../failing-server.ts";
import { ownCodexOnly } from "../storage/targets.ts";

async function pressIn(page: WebContents) {
  const noted = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: "a" });
  await noted;
  page.sendInputEvent({ type: "keyUp", keyCode: "a" });
}

const startupJob = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://orchard-lane.example/jobs/1",
  status: "in_progress" as const,
};

const foldersOf = (folder: string) => readdirSync(folder).filter((name) => name.startsWith("job-"));

async function leaveAtStart(
  page: WebContents,
  jobs: JobRuns,
  workspace: Workspace,
  folder: string,
) {
  const application = await workspace(addApplication(startupJob));
  const link = startupJob.sourceUrl;
  let leaving: Promise<boolean> | undefined;
  let atMove: string[] | undefined;
  let server: string | undefined;
  await jobs.turnThenFit({
    application,
    link,
    turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
    tools: async ({ drive }) => {
      drive();
      await pressIn(page);
      leaving = jobs.leaveWork(
        application,
        async () => {
          atMove = foldersOf(folder);
          await workspace(moveApplication(application, "archived"));
        },
        () => true,
      );
      const tools = await serveTools(Layer.empty);
      server = tools.url;
      return tools;
    },
  });
  assert.equal(await leaving, true);
  assert.deepEqual(atMove, []);
  assert.ok(server);
  await assert.rejects(fetch(server), /fetch failed/);
}

async function overlappingStarts(
  page: WebContents,
  jobs: JobRuns,
  workspace: Workspace,
  folder: string,
) {
  const application = await workspace(addApplication(startupJob));
  const link = startupJob.sourceUrl;
  const turn = jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" });
  const current = jobs.stillCurrent(application);
  let queued: Promise<void> | undefined;
  let closing: Promise<string[]> | undefined;
  const start = (close: boolean) =>
    jobs.turnThenFit({
      application,
      link,
      turn,
      tools: async ({ drive }) => {
        drive();
        if (close) {
          await workspace(keepPostingAnswer(application, "closed"));
          closing = jobs.settle(application).then(() => foldersOf(folder));
        } else queued = jobs.goOnUnlessAtWork(application, link, current);
        await pressIn(page);
        return serveTools(Layer.empty);
      },
    });
  await start(false);
  await queued;
  await start(true);
  const atClose = await closing;
  const runs = await workspace(runsOf(application));
  assert.deepEqual(
    runs.map((run) => run.events.find((event) => event.kind === "ended")?.reason),
    ["tookControl", "postingClosed"],
  );
  assert.equal(current(), false);
  assert.deepEqual(atClose, []);
}

async function duringStart(jobs: JobRuns, application: number, page: WebContents, input: string) {
  if (input === "stop") await jobs.stop(application);
  if (input === "button") {
    const activity = jobs.browserActivity();
    assert.ok(typeof activity === "object", "Take control must reach the starting fill");
    assert.equal(jobs.activity(application).turnId, activity.turnId);
    await jobs.takeControl(activity);
  }
  if (input === "key") await pressIn(page);
  if (input === "bar") await jobs.takeControl({ tab: page.id });
  if (input === "held") jobs.givePersonTab(application);
}

async function beforeSave(
  page: WebContents,
  jobs: JobRuns,
  application: number,
  other?: () => Promise<void>,
) {
  const ready = Promise.withResolvers<{ link: string; current: Current }>();
  const current = jobs.stillCurrent(application);
  const waiting = jobs.handBack(application, () => ready.promise);
  const activity = jobs.browserActivity();
  assert.ok(typeof activity === "object");
  assert.equal(jobs.personDrives(page.id), false);
  assert.equal(jobs.heldFor(page.id), undefined, "a queued fill has no form of its own");
  jobs.givePersonTab(application);
  assert.deepEqual(
    jobs.browserActivity(),
    activity,
    "a previous form cannot disable a queued fill",
  );
  if (other) {
    await other();
    assert.equal(jobs.activity(application).drives, false, "a later turn supersedes Hand back");
  } else {
    await pressIn(page);
    assert.equal(jobs.personDrives(page.id), true);
    assert.equal(jobs.browserActivity(), "person");
  }
  assert.equal(current(), false);
  ready.resolve({ link: startupJob.sourceUrl, current });
  await waiting;
  assert.equal(jobs.browserActivity(), "idle");
}

async function cancelledBeforeSave(page: WebContents, jobs: JobRuns, application: number) {
  for (const cancel of ["stop", "close", "leave", "take"]) {
    const ready = Promise.withResolvers<undefined>();
    const waiting = jobs.handBack(application, () => ready.promise);
    assert.ok(jobs.activity(application).working);
    if (cancel === "stop") await jobs.stop(application);
    if (cancel === "take") await jobs.takeControl({ tab: page.id });
    if (cancel === "close") await jobs.settle(application);
    if (cancel === "leave")
      await jobs.leaveWork(
        application,
        async () => undefined,
        () => true,
      );
    assert.equal(jobs.activity(application).working, false, cancel);
    assert.equal(jobs.anyWorking(), false);
    const replacement = Promise.withResolvers<undefined>();
    const again = jobs.handBack(application, () => replacement.promise);
    const activity = jobs.browserActivity();
    assert.ok(typeof activity === "object");
    ready.resolve(undefined);
    await waiting;
    assert.deepEqual(
      jobs.browserActivity(),
      activity,
      "the old save must leave the new fill alone",
    );
    replacement.resolve(undefined);
    await again;
    assert.equal(jobs.browserActivity(), "idle");
  }
}

function startupFill(application: number): TurnScope {
  const link = startupJob.sourceUrl;
  return {
    application,
    link,
    turn: jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" }),
    fillSite: async () => ({ sites: [link], form: link }),
    tools: async ({ drive }) => {
      drive();
      return serveTools(Layer.empty);
    },
  };
}

export function startupOptions(
  page: WebContents,
  folder: string,
  workspace: Workspace,
): Omit<JobRunOptions, "changed" | "harness"> {
  return {
    takeFailed: (error) => {
      throw error;
    },
    cleanupFailed: (error) => {
      throw error;
    },
    workspace,
    folder,
    runs: folder,
    tab: () => page,
    targets: ownCodexOnly,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  };
}

async function failedFillClose(page: WebContents, folder: string, workspace: Workspace) {
  const application = await workspace(addApplication(startupJob));
  const options = startupOptions(page, folder, workspace);
  const failures: unknown[] = [];
  const runs = sharedRuns(
    {
      ...options,
      harness: () => fakeHarness([]),
      changed: (id) => assert.equal(id, application),
      cleanupFailed: (error) => failures.push(error),
    },
    readerManager(() => undefined),
  );
  const { next } = nextTurnsOf(runs, oneAtATime());
  const completed = await next.runTurn({
    ...startupFill(application),
    tools: async ({ drive }) => {
      drive();
      return failingServer();
    },
  });
  assert.equal(completed, true);
  assert.equal(browserActivityOf(runs), "idle");
  assert.equal(failures.length, 1);
  assert.match(String(failures[0]), /Failed to close tools/);
  assert.equal(await next.runIfIdle(startupFill(application)), true);
}

async function failedHandBackNotice(page: WebContents, folder: string, workspace: Workspace) {
  const application = await workspace(addApplication(startupJob));
  const failed = new Error("Cannot notify the page");
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    harness: () => fakeHarness([]),
    changed: () => {
      throw failed;
    },
  });
  const before = page.listenerCount("before-input-event");
  const mouse = page.listenerCount("before-mouse-event");
  await assert.rejects(
    jobs.handBack(application, async () => undefined),
    failed,
  );
  assert.equal(jobs.browserActivity(), "idle");
  assert.equal(jobs.anyWorking(), false);
  assert.equal(page.listenerCount("before-input-event"), before);
  assert.equal(page.listenerCount("before-mouse-event"), mouse);
}

/** A move from the bar names the tab, so the page is at once the application's that takes it. */
const takenAtOnce = (page: WebContents) => (application: number) => {
  tabOwners.bindPrimary(page.id, application);
  return page;
};

async function pendingTurns(page: WebContents, folder: string, workspace: Workspace) {
  const application = await workspace(addApplication(startupJob));
  const other = await workspace(addApplication(startupJob));
  const options = { ...startupOptions(page, folder, workspace), tab: takenAtOnce(page) };
  const readers = readerManager(() => undefined);
  const idleFolders: string[] = [];
  let taking: Promise<void> | undefined;
  let cancel = false;
  const runs: Runs = sharedRuns(
    {
      ...options,
      harness: () => fakeHarness([]),
      changed: (id) => {
        if (!cancel || id !== application) return;
        if (!activityOf(runs, id).working) idleFolders.push(...foldersOf(folder));
        if (runs.driven.get(id)?.run === "starting" && !runs.driven.get(id)?.stopped)
          taking = takeControl(runs, { tab: page.id });
      },
    },
    readers,
  );
  const { next, unlessAtWork, retry, stillCurrent } = nextTurnsOf(runs, oneAtATime());
  const scope = startupFill(application);
  const ready = Promise.withResolvers<undefined>();
  const waiting = watchHandBack(runs, other, () => ready.promise, { unlessAtWork });
  const before = browserActivityOf(runs);
  const automatic = await next.runIfIdle(scope);
  const preserved = browserActivityOf(runs);
  ready.resolve(undefined);
  await waiting;
  const ended = Effect.runFork(Effect.succeed("done"));
  runs.working.set(application, ended);
  const restarted = await retry(stillCurrent(application)).runTurn(scope);
  runs.working.delete(application);
  const save = Promise.withResolvers<undefined>();
  const queued = watchHandBack(runs, application, () => save.promise, { unlessAtWork });
  await takeControl(runs, { tab: page.id });
  const fresh = await retry(stillCurrent(application)).runTurn(scope);
  save.resolve(undefined);
  await queued;
  cancel = true;
  await next.runTurn(scope);
  await taking;
  assert.ok(taking);
  const expected = {
    automatic: false,
    preserved: before,
    restarted: false,
    fresh: true,
    idleFolders: [],
  };
  assert.deepEqual({ automatic, preserved, restarted, fresh, idleFolders }, expected);
}

export async function takeAtStart(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const link = startupJob.sourceUrl;
  const application = await workspace(addApplication(startupJob));
  const tasks: string[] = [];
  let launches = 0;
  const changes: number[] = [];
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    tab: takenAtOnce(page),
    harness: () => {
      launches += 1;
      return fakeHarness([], {}, async (task) => {
        tasks.push(task);
      });
    },
    changed: (id) => changes.push(id),
  });
  assert.equal(jobs.browserActivity(), "idle");
  assert.deepEqual(changes, []);
  await page.loadURL("about:blank");
  await failedFillClose(page, folder, workspace);
  await failedHandBackNotice(page, folder, workspace);
  await pendingTurns(page, folder, workspace);
  await cancelledBeforeSave(page, jobs, application);
  await beforeSave(page, jobs, application);
  await beforeSave(page, jobs, application, () => leaveAtStart(page, jobs, workspace, folder));
  await overlappingStarts(page, jobs, workspace, folder);
  assert.equal(launches, 0);
  assert.equal(tasks.length, 0);
  const turn = jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" });
  for (const input of ["stop", "button", "key", "bar", "resume", "held"]) {
    const before: number = tasks.length;
    const taken = input === "key" || input === "bar" || input === "button";
    await jobs.turnThenFit({
      application,
      link,
      turn,
      tools: async ({ drive, run }) => {
        const owner = drive();
        assert.equal(jobs.working(application), false);
        const forms = heldBy(() => jobs);
        assert.equal(forms.lineFor(page.id), application);
        assert.deepEqual(forms.runForHold(application), { run, working: true });
        await duringStart(jobs, application, page, input);
        assert.equal(owner.isPersons(), input !== "resume");
        return serveTools(Layer.empty);
      },
    });
    assert.equal(tasks.length - before, taken || input === "stop" ? 0 : 1, input);
    const run = (await workspace(runsOf(application))).at(-1);
    assert.equal(run?.state, "ended");
    const ending = run?.events.find((event) => event.kind === "ended");
    assert.equal(ending?.reason, taken ? "tookControl" : input === "stop" ? "byPerson" : undefined);
    assert.equal(jobs.browserActivity(), "idle");
    assert.equal(jobs.activity(application).drives, false);
    assert.equal(launches, tasks.length);
    assert.deepEqual(foldersOf(folder), []);
  }
}
