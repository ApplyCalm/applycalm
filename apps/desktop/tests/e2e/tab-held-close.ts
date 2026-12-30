// A form held on the hidden host's real tab, on its application's line, which a closed posting or
// a move out of work drops unsent though the turn's tools fail to close (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { join } from "node:path";
import { dropForms, type FormWatch, holdForm } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { Effect, type Fiber } from "effect";
import type { OnBeforeRequestListenerDetails, WebContents } from "electron";
import { heldLines } from "../../src/main/held-lines.ts";
import { settleClosed } from "../../src/main/job-cleanup.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import type { StoppedBy } from "../../src/main/job-turn-end.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { turnEnds } from "../../src/main/turn-ends.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { failingServer } from "../failing-server.ts";

type Turn = Fiber.Fiber<string, unknown>;

/** The forms held on the host's real tab, each case in its own folder in `folder`. */
export async function heldOnTab(page: WebContents, folder: string) {
  await closedWithHeldForm(page, join(folder, "held"));
  await closedAfterSent(page, join(folder, "sent"));
}

async function closedWithHeldForm(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const { application, held } = await lineOf(workspace);
  const fiber = Effect.runFork(Effect.never);
  const ended = new AbortController().signal;
  const readers = readerManager(() => undefined);
  const runs = {
    working: new Map<number, Turn>([[application, fiber]]),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    options: { heldForms: held.formsOf },
    readers,
  };
  runs.ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  const check = heldOn(page, application, held.watch);
  await readers.readerFor(application, page, ended);
  // Another application's turn, whose harness has not started yet, has the tab now.
  const other = await workspace(newJob());
  await readers.readerFor(other, page, ended);
  await assert.rejects(settleClosed(runs, oneAtATime(), application), /Failed to close tools/);
  check(other);
  // Its harness then fails before its agent has the task. The tab stays the other's, as the
  // first application left work (council on PR 357).
  readers.giveBack(other);
  assert.equal(tabOwners.ownerOf(page.id), other);
  assert.equal(readers.currentApplication(), other);
  await (await readers.readerFor(other, page, ended)).close();
  tabOwners.forgetOwner(other);
}

/**
 * A form Send it let go is on its way while another application holds a newer form on the same
 * tab, so the first application's closed posting drops only its own forms (council on PR 357).
 */
async function closedAfterSent(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const { application, held, shows } = await lineOf(workspace);
  const other = await workspace(newJob());
  await workspace(startRun(other, "codex"));
  const ids: string[] = [];
  const answers: boolean[][] = [[], []];
  const hold = (request: number, of: number) =>
    holdForm(page, formRequest(request), ({ cancel }) => answers[of]?.push(cancel), {
      takes: () => true,
      held: (form, prior) => {
        ids.push(form.id);
        held.watch.held(form, prior);
      },
      ended: held.watch.ended,
    });
  tabOwners.bindPrimary(page.id, application);
  hold(-3, 0);
  await held.send(application, ids[0] ?? "");
  shows.on = other;
  tabOwners.bindPrimary(page.id, other);
  hold(-4, 1);
  const fiber = Effect.runFork(Effect.never);
  const runs = {
    working: new Map<number, Turn>([[application, fiber]]),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    options: { heldForms: held.formsOf },
    readers: readerManager(() => undefined),
  };
  runs.ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  await assert.rejects(settleClosed(runs, oneAtATime(), application), /Failed to close tools/);
  // The first form went on Send it, and the other application's form is still held.
  assert.deepEqual(answers, [[false], []]);
  dropForms();
  tabOwners.forgetOwner(other);
}

/** A new application with a run, and the line its held forms show on. */
export async function lineOf(workspace: Workspace) {
  const application = await workspace(newJob());
  await workspace(startRun(application, "codex"));
  // The application whose line a form held now shows on, as the turns' tab passes between them.
  const shows = { on: application };
  const held = heldLines({
    workspace,
    lineFor: () => shows.on,
    userOf: () => shows.on,
    toPerson: () => undefined,
    sends: () => undefined,
    changed: () => undefined,
    failed: (error) => assert.ifError(error),
  });
  return { application, held, shows };
}

export function heldOn(page: WebContents, application: number, line: FormWatch) {
  tabOwners.bindPrimary(page.id, application);
  const answers: boolean[] = [];
  const outcomes: string[] = [];
  holdForm(page, formRequest(-1), ({ cancel }) => answers.push(cancel), {
    takes: () => true,
    held: (form, prior) => {
      assert.equal(form.tab, page.id);
      line.held(form, prior);
    },
    ended: (form, end) => {
      outcomes.push(end);
      line.ended(form, end);
    },
  });
  return (owner?: number) => {
    assert.deepEqual(answers, [true]);
    assert.deepEqual(outcomes, ["unsent"]);
    assert.equal(tabOwners.ownerOf(page.id), owner);
  };
}

/** The request `id` of a form the page sent to its employer. */
export const formRequest = (id: number): OnBeforeRequestListenerDetails => ({
  id,
  url: "https://orchard.example/apply",
  method: "POST",
  resourceType: "mainFrame",
  referrer: "",
  timestamp: Date.now(),
  uploadData: [],
});

export const newJob = () =>
  addApplication({
    company: null,
    roleTitle: null,
    location: null,
    sourceUrl: "https://orchard.example/jobs/1",
    status: "in_progress",
  });
