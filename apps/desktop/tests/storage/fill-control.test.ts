// Whose tab a fill's run keeps, so a crash never gives a form of the person's back to the agent
// (ARCHITECTURE §4.3). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { TabOwner } from "@applycalm/browser-engine/owner";
import { addApplication } from "@applycalm/core/applications";
import { cutOff, endWorkingRuns } from "@applycalm/core/resume";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { fillOwner } from "../../src/main/fill-control.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { type Driven, sharedRuns, tookControl } from "../../src/main/job-tools.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const unexpected = () => assert.fail("Nothing here opens the tab or fails");

/** A tab the agent drives, with no page behind it. */
function owned(): TabOwner {
  const taken = new AbortController();
  return {
    agentActs: (act) => act(),
    agentMay: () => undefined,
    toPerson: () => taken.abort(),
    isPersons: () => taken.signal.aborted,
    taken: taken.signal,
    stop: () => undefined,
  };
}

const folder = testFolder("fill-control");
const workspace = openWorkspace(folder);
const options = {
  folder,
  workspace,
  runs: join(folder, "runs"),
  harness: () => fakeHarness([]),
  agentOf: () => runAgent(folder, { language: "en", appearance: "light" }, undefined),
  tab: unexpected,
  takeFailed: unexpected,
  cleanupFailed: unexpected,
  changed: () => undefined,
  playbooks: [],
  heldForms: () => new Set<string>(),
  appLanguage: () => "en" as const,
};

/** A fill at work in a tab the agent drives. */
async function filling() {
  const job = { company: null, roleTitle: null, location: null };
  const sourceUrl = "https://orchard-lane.example/jobs/1";
  const application = await workspace(addApplication({ ...job, sourceUrl, status: "in_progress" }));
  const run = await workspace(startRun(application, "codex"));
  const runs = sharedRuns(options, readerManager(options.tab, options.changed));
  const driven: Driven = { turnId: 1, owner: owned(), run };
  runs.driven.set(application, driven);
  return { application, run, runs, driven };
}

/** Whose tab the app says it was, after a crash that kept no end of the run. */
async function afterCrash(application: number) {
  await workspace(endWorkingRuns);
  return cutOff((await workspace(runsOf(application))).at(-1));
}

void test("a fill at work as the app crashes had the agent's tab", async () => {
  const { application, run, runs, driven } = await filling();
  fillOwner(runs, application, driven, run);
  assert.equal(await afterCrash(application), "agent");
});

for (const reason of ["button", "post"] as const)
  void test(`a ${reason} the guard refused leaves the tab the person's after a crash`, async () => {
    const { application, run, runs, driven } = await filling();
    await fillOwner(runs, application, driven, run).refused(reason);
    assert.equal(driven.owner.isPersons(), true);
    assert.equal(await afterCrash(application), "person");
  });

void test("a tab the person took is theirs after a crash", async () => {
  const { application, runs, driven } = await filling();
  runs.working.set(application, Effect.runFork(Effect.never));
  await tookControl(runs, application, driven);
  assert.equal(await afterCrash(application), "person");
});
