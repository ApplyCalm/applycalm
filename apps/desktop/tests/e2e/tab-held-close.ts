// A form held on the hidden host's real tab, on its application's line, which a closed posting or
// a move out of work drops unsent though the turn's tools fail to close (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { type FormWatch, holdForm } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication } from "@applycalm/core/applications";
import { startRun } from "@applycalm/core/runs";
import { Effect, type Fiber } from "effect";
import type { WebContents } from "electron";
import { heldLines } from "../../src/main/held-lines.ts";
import { settleClosed } from "../../src/main/job-cleanup.ts";
import type { StoppedBy } from "../../src/main/job-turn-end.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { turnEnds } from "../../src/main/turn-ends.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { failingServer } from "../failing-server.ts";

type Turn = Fiber.Fiber<string, unknown>;

export async function closedWithHeldForm(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const { application, held } = await lineOf(workspace);
  const fiber = Effect.runFork(Effect.never);
  const runs = {
    working: new Map<number, Turn>([[application, fiber]]),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
    ends: turnEnds(),
    options: { heldTabs: held.tabsOf },
  };
  runs.ends.keep(fiber, { over: new AbortController(), tools: await failingServer() });
  const check = heldOn(page, application, held.watch);
  // Another application's turn, whose harness failed before it started, has the tab now.
  const other = await workspace(newJob());
  tabOwners.bindPrimary(page.id, other);
  await assert.rejects(settleClosed(runs, oneAtATime(), application), /Failed to close tools/);
  check(other);
  tabOwners.forgetOwner(other);
}

/** A new application with a run, and the line its held forms show on. */
export async function lineOf(workspace: Workspace) {
  const application = await workspace(newJob());
  await workspace(startRun(application, "codex"));
  const held = heldLines({
    workspace,
    lineFor: () => application,
    toPerson: () => undefined,
    sends: () => undefined,
    changed: () => undefined,
  });
  return { application, held };
}

export function heldOn(page: WebContents, application: number, line: FormWatch) {
  tabOwners.bindPrimary(page.id, application);
  const answers: boolean[] = [];
  const outcomes: string[] = [];
  holdForm(
    page,
    {
      id: -1,
      url: "https://orchard.example/apply",
      method: "POST",
      resourceType: "mainFrame",
      referrer: "",
      timestamp: Date.now(),
      uploadData: [],
    },
    ({ cancel }) => answers.push(cancel),
    {
      takes: () => true,
      held: (form, prior) => {
        assert.equal(form.tab, page.id);
        line.held(form, prior);
      },
      ended: (form, end) => {
        outcomes.push(end);
        line.ended(form, end);
      },
    },
  );
  return (owner?: number) => {
    assert.deepEqual(answers, [true]);
    assert.deepEqual(outcomes, ["unsent"]);
    assert.equal(tabOwners.ownerOf(page.id), owner);
  };
}

export const newJob = () =>
  addApplication({
    company: null,
    roleTitle: null,
    location: null,
    sourceUrl: "https://orchard.example/jobs/1",
    status: "in_progress",
  });
