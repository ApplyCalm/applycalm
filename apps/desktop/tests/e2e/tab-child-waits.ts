// Send it on a form held in a tab a page opened waits while another application's turn starts on
// the first tab, as it does there, since that turn's agent drops every form held once it has the
// task. Once that turn took the tab, or gave it back, the form may go (Next 342, PR 365).
import assert from "node:assert/strict";
import { join } from "node:path";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import type { WebContents } from "electron";
import { heldLines } from "../../src/main/held-lines.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { newJob } from "./tab-held-close.ts";
import { letGoNotes } from "./tab-lent.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";
const FORM = { id: "child-form", site: "orchard.example" };
const STOPPED = /Codex stopped before the turn/;
type Harness = ReturnType<typeof fakeHarness>;

/** The cases of a form held in a tab a page opened, each in its own folder in `folder`. */
export async function childWaits(page: WebContents, folder: string) {
  await waitsWhileOtherStarts(page, join(folder, "starts"));
  await goesOnceOtherTook(page, join(folder, "took"));
}

/**
 * Turns on the host's tab, each with the next of `harnesses`, the held lines read as main.ts reads
 * them, and each application the page is told of.
 */
function runsOnTab(page: WebContents, folder: string, workspace: Workspace, harnesses: Harness[]) {
  const told: number[] = [];
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    harness: () => harnesses.shift() ?? assert.fail("No harness left for a turn"),
    changed: (application) => told.push(application),
  });
  const held = heldLines({
    workspace,
    lineFor: jobs.heldFor,
    userOf: (tabId) => jobs.sendsOn(tabId),
    toPerson: (application, tabId) => jobs.givePersonTab(application, tabId),
    sends: (application) => jobs.sentByPerson(application),
    changed: () => undefined,
  });
  const turn = (application: number, opened: () => void = () => undefined) =>
    jobs.turnThenFit({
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
  return { held, told, turn };
}

/** A tab a page of `application` opened, and how to close it. */
function childOf(page: WebContents, application: number) {
  const opener = page.id + 100;
  const child = opener + 1;
  tabOwners.bindPrimary(opener, application);
  tabOwners.inheritChild(opener, child);
  tabOwners.forget(opener);
  return { tab: child, close: () => tabOwners.forget(child) };
}

/** A third application holds a form in its own tab as the other's turn starts and then fails. */
async function waitsWhileOtherStarts(page: WebContents, folder: string) {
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
  const { held, told, turn } = runsOnTab(page, folder, workspace, [fakeHarness([]), failing]);
  await turn(first);
  const child = childOf(page, third);
  held.watch.held({ ...FORM, tab: child.tab }, undefined);
  const opened = Promise.withResolvers<void>();
  const ended = assert.rejects(turn(other, opened.resolve), STOPPED);
  await opened.promise;
  // Told as the tab is lent, so the third application's card says why Send it waits.
  const toldThird = () => told.filter((application) => application === third).length;
  assert.deepEqual([held.waiting(third), toldThird()], [[FORM.id], 1]);
  await held.send(third, FORM.id);
  assert.equal(await letGoNotes(workspace, third), 0);
  gate.resolve();
  await ended;
  assert.deepEqual([held.waiting(third), toldThird()], [[], 2]);
  await held.send(third, FORM.id);
  assert.equal(await letGoNotes(workspace, third), 1);
  held.watch.ended({ ...FORM, tab: child.tab }, "unsent");
  child.close();
  tabOwners.forgetOwner(first);
}

/** The other application's turn took the tab, so a form held after it in the third's tab may go. */
async function goesOnceOtherTook(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const [first, other, third] = [
    await workspace(newJob()),
    await workspace(newJob()),
    await workspace(newJob()),
  ];
  await workspace(startRun(third, "codex"));
  const { held, turn } = runsOnTab(page, folder, workspace, [fakeHarness([]), fakeHarness([])]);
  await turn(first);
  await turn(other);
  const child = childOf(page, third);
  held.watch.held({ ...FORM, tab: child.tab }, undefined);
  assert.deepEqual(held.waiting(third), []);
  held.watch.ended({ ...FORM, tab: child.tab }, "unsent");
  child.close();
  tabOwners.forgetOwner(other);
}
