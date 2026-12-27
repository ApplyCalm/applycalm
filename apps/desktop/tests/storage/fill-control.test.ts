// Whose tab a fill's run keeps, so a crash never gives a form of the person's back to the agent
// (ARCHITECTURE §4.3). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { TabOwner } from "@applycalm/browser-engine/owner";
import { forgetStarted, markStarted } from "@applycalm/browser-engine/page-started";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication } from "@applycalm/core/applications";
import { cutOff, endWorkingRuns } from "@applycalm/core/resume";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import {
  asQueued,
  fillOwner,
  formHeld,
  pageUsed,
  runBegan,
  unsentSince,
} from "../../src/main/fill-control.ts";
import { heldTabs, pagesKept } from "../../src/main/held-tabs.ts";
import { stopByPerson } from "../../src/main/job-cleanup.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import {
  type Driven,
  givePersonTab,
  sentByPerson,
  sharedRuns,
  takeControl,
  tookControl,
} from "../../src/main/job-tools.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { ownCodexOnly } from "./targets.ts";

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
  targets: ownCodexOnly,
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

void test("the tab is not theirs by a Stop, and is once they took it, before or after", async () => {
  const { application, run, runs, driven } = await filling();
  const theirs = () => heldTabs(runs, () => undefined).personHasTab(application);
  runs.working.set(application, Effect.runFork(Effect.never));
  fillOwner(runs, application, driven, run);
  assert.equal(theirs(), false);
  await stopByPerson(runs, application);
  assert.deepEqual([runs.control.get(application)?.owner, theirs()], ["person", false]);
  await tookControl(runs, application, driven);
  assert.equal(theirs(), true);
  await stopByPerson(runs, application);
  assert.equal(theirs(), true);
});

void test("a refused button gives the person the tab until they use it", async () => {
  const { application, run, runs, driven } = await filling();
  const { pagesHand } = heldTabs(runs, () => undefined);
  const { refused } = fillOwner(runs, application, driven, run);
  assert.equal(pagesHand(application), undefined);
  await refused("button");
  const control = runs.control.get(application);
  assert.equal(pagesHand(application), "refused");
  pageUsed(runs, application);
  assert.equal(pagesHand(application), "taken");
  // A request that began before the press still stands.
  assert.equal(runs.control.get(application), control);
});

void test("a post that never opened is told of as refused, and one the person's tab made is not", async () => {
  const first = await filling();
  await fillOwner(first.runs, first.application, first.driven, first.run).refused("post");
  const handOf = ({ runs, application }: typeof first) =>
    heldTabs(runs, () => undefined).pagesHand(application);
  assert.equal(handOf(first), "refused");
  // Its form was held after all, so its own line says that it waits.
  formHeld(first.runs, first.application);
  assert.equal(handOf(first), undefined);
  const second = await filling();
  fillOwner(second.runs, second.application, second.driven, second.run);
  await tookControl(second.runs, second.application, second.driven);
  assert.equal(handOf(second), "taken");
});

void test("a Reload as the harness of a crashed page's turn exits only takes the tab", async () => {
  const { application, run, runs, driven } = await filling();
  const fiber = Effect.runFork(Effect.never);
  runs.working.set(application, fiber);
  fillOwner(runs, application, driven, run);
  runs.stoppedBy.set(fiber, "tabCrashed");
  await takeControl(runs, "reload");
  assert.equal(driven.owner.isPersons(), true);
  // Their answer to the turn's question still goes on with the form.
  assert.equal(runs.control.get(application)?.owner, "agent");
  // The app closing before the run's end is kept leaves the page they opened again to them.
  assert.equal(await afterCrash(application), "person");
});

void test("every other move there, and a Reload in a turn at work, keep the tab theirs", async () => {
  for (const press of ["button", "bar", "after a reload", "at work"] as const) {
    const { application, run, runs, driven } = await filling();
    const fiber = Effect.runFork(Effect.never);
    runs.working.set(application, fiber);
    fillOwner(runs, application, driven, run);
    if (press !== "at work") runs.stoppedBy.set(fiber, "tabCrashed");
    if (press === "after a reload" || press === "at work") await takeControl(runs, "reload");
    const fill = { application: String(application), turnId: driven.turnId };
    if (press !== "at work") await takeControl(runs, press === "button" ? fill : undefined);
    assert.equal(runs.control.get(application)?.owner, "person", press);
    assert.equal(await afterCrash(application), "person", press);
  }
});

void test("the person's Send it while a later fill starts leaves them the tab after a crash", async () => {
  const { application, runs } = await filling();
  runs.working.set(application, Effect.runFork(Effect.never));
  sentByPerson(runs, application);
  assert.equal(await afterCrash(application), "person");
});

void test("their Send it as a fill's end is saved, or on a job link's turn, does too", async () => {
  const saving = await filling();
  saving.driven.run = "saving";
  sentByPerson(saving.runs, saving.application);
  assert.equal(await afterCrash(saving.application), "person");
  const link = await filling();
  link.runs.driven.delete(link.application);
  sentByPerson(link.runs, link.application);
  assert.equal(await afterCrash(link.application), "person");
});

void test("a tab the person took before the fill's harness started is theirs after a crash", async () => {
  for (const at of ["run", "starting"] as const) {
    const { application, run, runs, driven } = await filling();
    driven.run = at === "run" ? run : at;
    await tookControl(runs, application, driven);
    assert.equal(await afterCrash(application), "person", at);
  }
});

void test("a form the page sent by itself leaves them the tab before its note is kept", async () => {
  const { application, runs } = await filling();
  givePersonTab(runs, application);
  assert.equal(await afterCrash(application), "person");
});

void test("a form in a tab the person opened has its line, and takes the first tab from no agent", async () => {
  const { application, runs, driven } = await filling();
  const { heldFor, givePersonTab: toPerson, sentByPerson: sends } = heldTabs(runs, () => undefined);
  const [first, own] = [9710, 9711];
  tabOwners.bindPrimary(first, application);
  tabOwners.inheritChild(first, own);
  tabOwners.markOwn(own);
  const before = runs.control.get(application);
  try {
    runs.working.set(application, Effect.runFork(Effect.never));
    toPerson(application, own);
    sends(application, own);
    assert.equal(driven.owner.isPersons(), false);
    assert.deepEqual(runs.control.get(application), before);
    assert.equal(runs.sent.get(application), undefined, "no turn asked for before gives way");
    assert.equal(heldFor(own), application);
    // While a turn that never drives the tab works, a popup's form is cancelled, and this one waits.
    runs.driven.delete(application);
    assert.equal(heldFor(own), application);
  } finally {
    for (const id of [first, own]) tabOwners.forget(id);
  }
});

void test("a page whose form was held stays its application's as the person sends that form", async () => {
  const { application, runs } = await filling();
  runs.driven.delete(application);
  const { holdsPage } = heldTabs(runs, () => undefined);
  assert.equal(holdsPage(application), false);
  // No turn drives the page, and no form of it is held any more once theirs is on its way.
  givePersonTab(runs, application);
  assert.equal(holdsPage(application), true);
});

void test("a page the person began a form on by hand stays its application's while it shows", async () => {
  const { application, runs } = await filling();
  runs.driven.delete(application);
  const { holdsPage } = heldTabs(runs, () => undefined);
  const history = { urls: ["https://orchard-lane.example/apply"] };
  const page = {
    id: 9700,
    navigationHistory: {
      getAllEntries: () => history.urls.map((url) => ({ url })),
      getActiveIndex: () => 0,
    },
  };
  tabOwners.bindPersons(page.id, application);
  try {
    assert.equal(holdsPage(application), false);
    markStarted(page);
    assert.equal(holdsPage(application), true);
    assert.equal(holdsPage(application + 1), false);
    forgetStarted(page);
    assert.equal(holdsPage(application), false);
  } finally {
    tabOwners.forget(page.id);
  }
});

void test("their move of the tab a fill is about to take, by the browser bar, starts no fill", async () => {
  const { application, runs } = await filling();
  const { keptTabMoved } = pagesKept(runs);
  const link = "https://orchard-lane.example/jobs/1";
  const asked = () => {
    const unsent = unsentSince(runs, application);
    const queued = asQueued(runs, {
      application,
      link,
      turn: unexpected,
      unsent,
      fillSite: unexpected,
    });
    return () => "unsent" in queued && queued.unsent?.();
  };
  // Another application's kept tab is not the one this fill takes.
  const beside = asked();
  keptTabMoved(application + 1);
  assert.equal(beside(), true);
  // Its own waits beside the agent's.
  keptTabMoved(application);
  assert.equal(beside(), false);
  // The agent's tab may be the one it takes.
  const next = asked();
  await takeControl(runs);
  assert.equal(next(), false);
});

void test("a run that begins once the tab is the person's says so", async () => {
  const { application, run, runs, driven } = await filling();
  const scope = { application, link: "https://orchard-lane.example/jobs/1", turn: "" };
  const over = new AbortController().signal;
  await runBegan(runs, scope, { owner: driven }, { run, over });
  assert.equal(runs.latestRun.get(application)?.run, run);
  driven.owner.toPerson();
  await runBegan(runs, scope, { owner: driven }, { run, over });
  assert.equal(await afterCrash(application), "person");
  const asked = await filling();
  const sent = { ...scope, application: asked.application, unsent: () => false };
  await runBegan(asked.runs, sent, {}, { run: asked.run, over });
  assert.equal(await afterCrash(asked.application), "person");
});
