// Send it on a form held in a tab a page opened waits while another application's turn starts on
// the first tab, as it does there, since that turn's agent drops every form held once it has the
// task. Once that turn took the tab, or its start ended, the form may go (Next 342, PR 365).
import assert from "node:assert/strict";
import { join } from "node:path";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { startRun } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import type { WebContents } from "electron";
import { type HeldLines, heldLines } from "../../src/main/held-lines.ts";
import { leaveWork } from "../../src/main/job-cleanup.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { heldTabs } from "../../src/main/held-tabs.ts";
import { type Runs, sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { newJob } from "./tab-held-close.ts";
import { letGoNotes } from "./tab-lent.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";
const FORM = { id: "child-form", site: "orchard.example" };
const STOPPED = /Codex stopped before the turn/;
type Harness = ReturnType<typeof fakeHarness>;
type OnTab = Awaited<ReturnType<typeof threeOnTab>>;
// Whose the first tab was before the other's turn starts.
type Had = "first" | "other" | "none";

/** The cases of a form held in a tab a page opened, each in its own folder in `folder`. */
export async function childWaits(page: WebContents, folder: string) {
  // The first tab was the first application's, the other's own (council on PR 367), or no one's.
  for (const had of ["first", "other", "none"] satisfies Had[]) {
    await waitsWhileOtherStarts(page, join(folder, `starts-${had}`), had);
  }
  await waitsOnceKept(page, join(folder, "kept"));
  await waitsOnceLenderLeft(page, join(folder, "left"));
  await goesOnceOtherTook(page, join(folder, "took"));
  await goesOnPersonsTab(page, join(folder, "persons"));
}

/**
 * Turns on the host's tab, each with the next of `harnesses`, the held lines wired as main.ts wires
 * them, each application the page is told of, the forms it read as waiting when the tab's turns
 * last told it, a move out of work, and the end of a case, which closes its reader so the host's
 * tab keeps no listener of it.
 */
function runsOnTab(page: WebContents, folder: string, workspace: Workspace, harnesses: Harness[]) {
  const told: number[] = [];
  const heard = new Map<number, readonly string[]>();
  const readers = readerManager((application) => {
    told.push(application);
    heard.set(application, held.waiting(application));
  });
  const runs: Runs = sharedRuns(
    {
      ...startupOptions(page, folder, workspace),
      harness: () => harnesses.shift() ?? assert.fail("No harness left for a turn"),
      changed: (application) => told.push(application),
      heldForms: (application, tabId) => held.formsOf(application, tabId),
    },
    readers,
  );
  const tabs = heldTabs(runs, () => readers.currentApplication());
  const held: HeldLines = heldLines({
    workspace,
    lineFor: tabs.heldFor,
    userOf: (tabId) => readers.sendsOn(tabId),
    toPerson: tabs.givePersonTab,
    sends: tabs.sentByPerson,
    changed: () => undefined,
    failed: (error) => assert.ifError(error),
  });
  const starting = oneAtATime();
  const { next } = nextTurnsOf(runs, starting);
  const leave = (application: number, move: () => Promise<void>) =>
    starting.inTurn(() => leaveWork(runs, application, move, () => true));
  const done = async () => {
    const last = readers.currentApplication();
    if (last !== undefined)
      await (await readers.readerFor(last, page, AbortSignal.abort())).close();
  };
  const turn = (application: number, opened: () => void = () => undefined) =>
    next.runTurn({
      application,
      link: LINK,
      turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: async ({ drive, browser }) => {
        drive();
        await browser();
        opened();
        return serveTools(Layer.empty);
      },
    });
  return { held, told, heard, turn, leave, done };
}

/**
 * Three applications on the host's tab, the third at work, with `before` turns that go, then one
 * that fails to start once `gate` opens. The third holds a form in a tab its page opened.
 */
async function threeOnTab(page: WebContents, folder: string, before: number) {
  const workspace = openWorkspace(folder);
  const [first, other, third] = [
    await workspace(newJob()),
    await workspace(newJob()),
    await workspace(newJob()),
  ];
  await workspace(startRun(third, "codex"));
  const gate = Promise.withResolvers<void>();
  const failing = fakeHarness([], {
    starts: async () => {
      await gate.promise;
      throw new Error("Codex stopped before the turn");
    },
  });
  const harnesses = [...Array.from({ length: before }, () => fakeHarness([])), failing];
  const runs = runsOnTab(page, folder, workspace, harnesses);
  return { workspace, first, other, third, gate, ...runs };
}

/** The other's turn, started once its tools are up, and its failed end. */
async function otherStarting(apps: OnTab) {
  const opened = Promise.withResolvers<void>();
  const ended = assert.rejects(apps.turn(apps.other, opened.resolve), STOPPED);
  await opened.promise;
  return { ended };
}

/** A tab a page of the third opened, with a form held there, and how to end the case. */
function childOf(page: WebContents, apps: Pick<OnTab, "third" | "held" | "done">) {
  const opener = page.id + 100;
  const child = opener + 1;
  tabOwners.bindPrimary(opener, apps.third);
  tabOwners.inheritChild(opener, child);
  tabOwners.forget(opener);
  apps.held.watch.held({ ...FORM, tab: child }, undefined);
  return async () => {
    await apps.done();
    apps.held.watch.ended({ ...FORM, tab: child }, "unsent");
    tabOwners.forget(child);
    const owner = tabOwners.ownerOf(page.id);
    if (owner !== undefined) tabOwners.forgetOwner(owner);
  };
}

/** The third holds a form in its own tab as the other's turn starts and then fails. */
async function waitsWhileOtherStarts(page: WebContents, folder: string, had: Had) {
  const apps = await threeOnTab(page, folder, had === "none" ? 0 : 1);
  const { workspace, third, gate, held, told, heard } = apps;
  if (had !== "none") await apps.turn(had === "first" ? apps.first : apps.other);
  const close = childOf(page, apps);
  const { ended } = await otherStarting(apps);
  // Told as the tab is lent, so the third application's card, read then, says why Send it waits.
  const toldThird = () => told.filter((application) => application === third).length;
  assert.deepEqual([held.waiting(third), toldThird(), heard.get(third)], [[FORM.id], 1, [FORM.id]]);
  await held.send(third, FORM.id);
  assert.equal(await letGoNotes(workspace, third), 0);
  gate.resolve();
  await ended;
  assert.deepEqual([held.waiting(third), toldThird(), heard.get(third)], [[], 2, []]);
  await held.send(third, FORM.id);
  assert.equal(await letGoNotes(workspace, third), 1);
  await close();
}

/**
 * A form on the other's line on the first tab keeps that tab the other's while its turn starts,
 * and the third's form waits until that start ends all the same (council on PR 367). No turn
 * came before, so the first tab's form goes on the starting turn's line.
 */
async function waitsOnceKept(page: WebContents, folder: string) {
  const apps = await threeOnTab(page, folder, 0);
  const { other, third, gate, held } = apps;
  const close = childOf(page, apps);
  const { ended } = await otherStarting(apps);
  const own = { id: "first-tab-form", site: FORM.site, tab: page.id };
  held.watch.held(own, undefined);
  assert.deepEqual([held.waiting(other), held.waiting(third)], [[], [FORM.id]]);
  gate.resolve();
  await ended;
  assert.deepEqual([held.waiting(third), tabOwners.ownerOf(page.id)], [[], other]);
  held.watch.ended(own, "unsent");
  await close();
}

/**
 * The application that lent the first tab leaves work while the other's turn starts, so the
 * third's form waits until that start ends, and the tab stays the other's (council on PR 367).
 */
async function waitsOnceLenderLeft(page: WebContents, folder: string) {
  const apps = await threeOnTab(page, folder, 1);
  const { workspace, first, other, third, gate, held } = apps;
  await apps.turn(first);
  const close = childOf(page, apps);
  const { ended } = await otherStarting(apps);
  const move = () => workspace(moveApplication(first, "archived"));
  assert.equal(await apps.leave(first, move), true);
  assert.deepEqual(held.waiting(third), [FORM.id]);
  gate.resolve();
  await ended;
  assert.deepEqual([held.waiting(third), tabOwners.ownerOf(page.id)], [[], other]);
  await close();
}

/**
 * The other application's agent took the tab, so a form held in the third's tab while that turn goes
 * on may go (council on PR 367).
 */
async function goesOnceOtherTook(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const [first, other, third] = [
    await workspace(newJob()),
    await workspace(newJob()),
    await workspace(newJob()),
  ];
  await workspace(startRun(third, "codex"));
  const [handed, release] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const going = fakeHarness([], { released: () => release.promise }, () =>
    Promise.resolve(handed.resolve()),
  );
  const apps = runsOnTab(page, folder, workspace, [fakeHarness([]), going]);
  await apps.turn(first);
  const turned = apps.turn(other);
  await handed.promise;
  const close = childOf(page, { ...apps, third });
  assert.deepEqual(apps.held.waiting(third), []);
  release.resolve();
  await turned;
  await close();
}

/**
 * The first tab is the person's as the other's harness hands its agent the task, so that agent
 * never takes it, and the third's form may go while the other's turn goes on (council on PR 367).
 */
async function goesOnPersonsTab(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const [other, third] = [await workspace(newJob()), await workspace(newJob())];
  await workspace(startRun(third, "codex"));
  const [gate, handed, release] = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];
  const ends = { starts: () => gate.promise, released: () => release.promise };
  const going = fakeHarness([], ends, () => Promise.resolve(handed.resolve()));
  const apps = runsOnTab(page, folder, workspace, [going]);
  const close = childOf(page, { ...apps, third });
  const opened = Promise.withResolvers<void>();
  const turned = apps.turn(other, opened.resolve);
  await opened.promise;
  // A form on the other's line on the first tab gives the person that tab.
  const own = { id: "first-tab-form", site: FORM.site, tab: page.id };
  apps.held.watch.held(own, undefined);
  assert.deepEqual(apps.held.waiting(third), [FORM.id]);
  gate.resolve();
  await handed.promise;
  assert.deepEqual(apps.held.waiting(third), []);
  release.resolve();
  await turned;
  apps.held.watch.ended(own, "unsent");
  await close();
}
