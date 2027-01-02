// Hand back beside the line (ARCHITECTURE §4.3): the agent gets the page the person gave back, and
// no page the site led to while the turn waited. A press while it starts keeps the page theirs, and
// another application asked for meanwhile takes nothing over.
import assert from "node:assert/strict";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { changeStatus, runsOf } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { domainAt } from "@applycalm/browser-engine/guard/domain";
import { pageEmptied, readableFor } from "@applycalm/browser-engine/page-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import type { WebContents } from "electron";
import { handedBackTurns } from "../../src/main/hand-back.ts";
import { type Current, jobRuns, nextTurnsOf } from "../../src/main/job-run.ts";
import type { KeptPages } from "../../src/main/kept-tabs.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { emptyServer } from "../storage/job-run-setup.ts";
import { startupOptions } from "./tab-startup.ts";
import { runsOnTab } from "./tab-read-after.ts";

const pageOf = (title: string) => `data:text/html,<title>${title}</title>`;

/** The host's tab as `application`'s, from the start or, with `unseen`, once a turn took it. */
function tabKept(page: WebContents, application: number, unseen: boolean) {
  let taken = !unseen;
  const kept: KeptPages = {
    room: () => true,
    waiting: () => 0,
    holders: () => [],
    given: () => (taken ? page : undefined),
    turnsTabs: () => (taken ? [page.id] : []),
    turnIn: () => (taken ? application : undefined),
    turnOver: () => undefined,
    shown: () => page.id,
  };
  const tab = () => {
    taken = true;
    return page;
  };
  return { kept, tab };
}

/**
 * Runs with a line on the host's tab, where `application` is due its fill. `asked` hears each time
 * a start reads which agent to use. With `unseen`, the pane shows the application no page until a
 * turn of it took the tab.
 */
async function lined(
  page: WebContents,
  folder: string,
  asked: () => void = () => undefined,
  unseen = false,
) {
  const opened = openWorkspace(folder);
  // Every application a read of the line found there.
  const inLine = new Set<number>();
  const workspace: Workspace = async (effect) => {
    const read = await opened(effect);
    if (Object.is(effect, waitingLine))
      for (const one of await opened(waitingLine)) inLine.add(one.application);
    return read;
  };
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    ...tabKept(page, application, unseen),
    harness: () => fakeHarness([]),
    changed: () => undefined,
    agentOf: (pick) => {
      asked();
      return runAgent(folder, { language: "en", appearance: "light" }, pick);
    },
    places: () => 2,
  });
  const { line } = jobs;
  assert.ok(line);
  const before = (await workspace(runsOf(application))).length;
  const until = async (done: () => Promise<boolean>): Promise<void> => {
    if (await done()) return;
    await setImmediate();
    return until(done);
  };
  /** Another application's turn has the place the tests leave, or both of them. */
  const holdsAll = () => {
    const holds = [line.holds(application + 1), line.holds(application + 2)];
    return () => holds.forEach((over) => over());
  };
  return {
    workspace,
    application,
    jobs,
    line,
    inLine,
    holdsAll,
    until,
    ran: async () => (await workspace(runsOf(application))).length - before,
    /** Waits until its turn came and no turn works or starts. */
    over: () =>
      until(async () => !line.waits(application) && (await line.view()).running.length === 0),
    current: jobs.stillCurrent(application),
  };
}

/**
 * The agent reads the page the person gave back, and none the site led to since: where every place
 * is taken, and where the page is on no website anyone works on but the application's form is.
 */
async function handedBackThenMoved(page: WebContents, folder: string) {
  for (const [name, moved, onSite] of [
    ["stays", false, false],
    ["moved", true, false],
    ["stays-site", false, true],
    ["moved-site", true, true],
  ] as const) {
    const at = join(folder, name);
    const { application, jobs, line, current, ...held } = await lined(page, at);
    pageEmptied(page);
    await page.loadURL(pageOf("Form"));
    const release = onSite ? line.holds(application + 1, domainAt(ORCHARD)) : held.holdsAll();
    await jobs.handBack(application, async () => ({ link: LINK, current }));
    await held.until(async () => line.waits(application));
    assert.equal(readableFor(page, application), false, "nobody reads it while it waits");
    if (moved) await page.loadURL(pageOf("Elsewhere"));
    release();
    await held.over();
    assert.equal(await held.ran(), 1);
    assert.equal(readableFor(page, application), !moved, moved ? "after a move" : "as given");
  }
}

/**
 * A turn gets no page the pane did not show as the person pressed Hand back, though it works in
 * that tab, whether it starts at once or waits.
 */
async function handedBackUnseen(page: WebContents, folder: string) {
  for (const waits of [false, true]) {
    const at = join(folder, waits ? "waits" : "now");
    const { application, jobs, current, ...held } = await lined(page, at, undefined, true);
    pageEmptied(page);
    await page.loadURL(pageOf("Another application"));
    const release = waits ? held.holdsAll() : () => undefined;
    await jobs.handBack(application, async () => ({ link: LINK, current }));
    release();
    await held.over();
    assert.equal(await held.ran(), 1);
    assert.equal(readableFor(page, application), false, at);
  }
}

/** A use of the page as the turn of an earlier Hand back starts leaves the page the person's. */
async function usedAsItStarts(page: WebContents, folder: string) {
  const uses: (() => void)[] = [];
  const asked = () => uses.pop()?.();
  const { application, jobs, current, ...held } = await lined(page, folder, asked);
  const release = held.holdsAll();
  await jobs.handBack(application, async () => ({ link: LINK, current }));
  uses.push(() => jobs.used(application));
  release();
  await held.over();
  assert.equal(await held.ran(), 0);
  assert.deepEqual(await held.workspace(waitingLine), []);
  assert.equal(await held.workspace(statusOf(application)), "needs_you");
}

/** A turn that ran as soon as the line came free leaves its application as its end left it. */
async function freeAsItSaves(page: WebContents, folder: string) {
  const { workspace, application, jobs, current, ...held } = await lined(page, folder);
  const release = held.holdsAll();
  await jobs.handBack(application, async () => {
    await workspace(changeStatus(application, "in_progress"));
    release();
    return { link: LINK, current };
  });
  await held.over();
  assert.equal(await held.ran(), 1);
  assert.equal(await workspace(statusOf(application)), "in_progress");
}

/** An application asked for while a Hand back saves waits for the turn of the Hand back. */
async function askedDuringHandBack(page: WebContents, folder: string) {
  const { workspace, application, jobs, line, current, ...held } = await lined(page, folder);
  const beside = line.holds(application + 2);
  const ready = Promise.withResolvers<{ link: string; current: Current }>();
  const handing = jobs.handBack(application, () => ready.promise);
  const link = "https://orchard-lane.example/jobs/2";
  const job = { company: null, roleTitle: null, location: null, sourceUrl: link };
  const other = await workspace(addApplication({ ...job, status: "in_progress" }));
  const turn = jobTurn(link, { messages: [], newMessages: [], appLanguage: "en" });
  const asked = jobs.turnThenFit({ application: other, link, turn, tools: emptyServer });
  await asked;
  assert.equal((await workspace(runsOf(other))).length, 0);
  ready.resolve({ link: LINK, current });
  await handing;
  await held.until(async () => (await held.ran()) === 1);
  // Its place was its own all along, so it never had to wait for one.
  assert.deepEqual([...held.inLine], [other]);
  beside();
  await held.over();
  assert.equal(await held.ran(), 1);
  assert.equal((await workspace(runsOf(other))).length > 0, true);
}

/** A Hand back whose turn starts at once gives the page. One given before gives no page since. */
async function handedBackBefore(page: WebContents, folder: string) {
  for (const gaveBack of [false, true]) {
    const at = join(folder, gaveBack ? "late" : "now");
    const application = await approvedFill(openWorkspace(at), at, [ORCHARD]);
    const { runs } = runsOnTab(page, at, () => fakeHarness([]));
    const { unlessAtWork } = nextTurnsOf(runs, oneAtATime());
    pageEmptied(page);
    await handedBackTurns(runs, application, async () => undefined, { unlessAtWork, gaveBack });
    assert.equal(readableFor(page, application), !gaveBack);
  }
}

/** The cases of Hand back beside the line, each in its own folder. */
export async function handedBackInLine(page: WebContents, folder: string) {
  await handedBackBefore(page, join(folder, "before"));
  await handedBackThenMoved(page, join(folder, "moves"));
  await handedBackUnseen(page, join(folder, "unseen"));
  await usedAsItStarts(page, join(folder, "used"));
  await freeAsItSaves(page, join(folder, "free"));
  await askedDuringHandBack(page, join(folder, "asked"));
}
