// A status the person chooses as the thanks of their form are read, in the app's real runs: it
// stands, and the work the person goes on with is left alone (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { planFollowUp } from "@applycalm/core/agent-plans";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { listFollowUps } from "@applycalm/core/follow-ups";
import { runsOf, startRun } from "@applycalm/core/runs";
import { placeOf } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Effect, Layer } from "effect";
import { archiveUndone, moved } from "../../src/main/job-request-order.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { sentForms } from "../../src/main/sent-forms.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { Status } from "../../src/shared/applications.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { approvedFill } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";
import { ownCodexOnly } from "./targets.ts";

// Made-up data only (AGENTS.md, rule 8).
const FORM = "https://apply.orchard-lane.example/jobs/4567890/apply";
const END = {
  outcome: "applied",
  site: "apply.orchard-lane.example",
  from: [FORM],
  shownAt: [FORM],
  held: [],
} as const;
const folders = testFolder("sent-forms-moves");

const settings = (): Settings => ({ language: "en", appearance: "system" });
const rise = (error: unknown) => {
  throw error;
};

/** The runs of an application at work, with the tabs `tab` and `tab + 1`, which a page opened. */
async function atWork(tab: number) {
  const folder = mkdtempSync(join(folders, "moves-"));
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [FORM]);
  const working = Promise.withResolvers<void>();
  const jobs = jobRuns({
    takeFailed: rise,
    cleanupFailed: rise,
    workspace,
    folder,
    runs: folder,
    harness: () => fakeHarness([], { waits: true, released: async () => working.resolve() }),
    targets: ownCodexOnly,
    agentOf: (pick) => runAgent(folder, { language: "en", appearance: "light" }, pick),
    tab: () => assert.fail("This turn has no browser tools"),
    changed: () => undefined,
    playbooks: [],
    heldForms: () => new Set(),
    appLanguage: () => "en",
  });
  tabOwners.bindPrimary(tab, application);
  tabOwners.inheritChild(tab, tab + 1);
  const services = {
    runs: jobs,
    workspace,
    settings,
    changed: () => undefined,
    actionFailed: rise,
  };
  const choose = (status: Status) =>
    moved(services, jobs.moves, { application: String(application), status });
  const undo = () => archiveUndone(services, String(application));
  return { workspace, application, jobs, working: working.promise, choose, undo };
}

void test("a status the person chooses as the thanks wait their turn stops no work", async (t) => {
  const tab = 700;
  const { workspace, application, jobs, working, choose } = await atWork(tab);
  const turn = jobs.turnThenFit({
    application,
    link: FORM,
    turn: { prompt: "Go on", compactPrompt: "Go on", task: "Go on" },
    tools: () => serveTools(Layer.empty),
  });
  const saving = Promise.withResolvers<void>();
  t.after(async () => {
    saving.resolve();
    await jobs.quit();
    await turn;
  });
  await working;
  // The move of another application is still being saved, so the thanks wait behind it.
  const other = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: "https://jobs.example.org/2",
      status: "in_progress",
    }),
  );
  const before = jobs.leaveWork(
    other,
    () => saving.promise,
    () => true,
  );
  const waits = Promise.withResolvers<void>();
  const settled = Promise.withResolvers<void>();
  const watch = sentForms({
    workspace,
    settings,
    runs: () => ({
      ...jobs,
      leaveWork: (...asked) => {
        waits.resolve();
        return jobs.leaveWork(...asked);
      },
    }),
    changed: () => settled.resolve(),
    failed: settled.reject,
  });
  const tell = watch.begins(tab + 1)?.tell;
  assert.ok(tell);
  const saved = tell(END);
  await waits.promise;
  await choose("needsYou");
  saving.resolve();
  await Promise.all([before, saved, settled.promise]);
  assert.equal(jobs.working(application), true, "the turn goes on");
  assert.equal(tabOwners.ownerOf(tab + 1), application);
  assert.equal(await workspace(statusOf(application)), "needs_you");
  const noted = (await workspace(runsOf(application))).flatMap((run) => run.events);
  assert.equal(noted.filter(({ kind }) => kind === "maybeSent").length, 1);
});

void test("an application the person marks as applied gets a reminder, which the next status ends", async () => {
  const { workspace, application, jobs, choose } = await atWork(720);
  await choose("applied");
  const [reminder] = await workspace(listFollowUps);
  assert.equal(reminder?.application, application);
  await choose("interview");
  assert.deepEqual(await workspace(listFollowUps), []);
  await jobs.quit();
});

void test("an application the person marks as applied keeps the day its agent planned", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 26, 12).getTime() });
  const { workspace, application, jobs, choose } = await atWork(725);
  await workspace(
    Effect.gen(function* () {
      yield* planFollowUp(yield* startRun(application, "codex"), 30);
    }),
  );
  await choose("applied");
  const [reminder] = await workspace(listFollowUps);
  assert.equal(reminder?.dueOn, "2027-01-25");
  await jobs.quit();
});

void test("an application that stays at work after all keeps its tabs", async () => {
  const tab = 710;
  const { application, jobs } = await atWork(tab);
  assert.equal(
    await jobs.leaveWork(
      application,
      async () => "stays",
      () => true,
    ),
    true,
  );
  assert.deepEqual([tab, tab + 1].map(tabOwners.ownerOf), [application, application]);
});

for (const leftFirst of [false, true])
  void test(`a job whose posting closed ${leftFirst ? "after it left work " : ""}gets no tab back`, async () => {
    const tab = leftFirst ? 720 : 730;
    const { workspace, application, jobs, choose } = await atWork(tab);
    if (leftFirst) await choose("archived");
    await workspace(keepPostingAnswer(application, "closed"));
    await jobs.settle(application);
    await choose("needsYou");
    assert.deepEqual([tab, tab + 1].map(tabOwners.ownerOf), [undefined, undefined]);
  });

void test("undoing an archive brings the application back with its tabs, once", async () => {
  const tab = 740;
  const { workspace, application, choose, undo } = await atWork(tab);
  assert.equal(await undo(), false, "nothing was archived");
  const before = await workspace(placeOf(application));
  await choose("archived");
  assert.deepEqual([tab, tab + 1].map(tabOwners.ownerOf), [undefined, undefined]);
  // Another application's turn took the tab meanwhile, which it keeps.
  tabOwners.bindPrimary(tab, application + 1);
  assert.equal(await undo(), true);
  assert.deepEqual(await workspace(placeOf(application)), before);
  assert.deepEqual([tab, tab + 1].map(tabOwners.ownerOf), [application + 1, application]);
  assert.equal(await undo(), false, "it is back already");
});

for (const to of ["needsYou", "applied"] as const)
  void test(`an archived application moved to ${to} by its status is no archive that Undo takes back`, async () => {
    const tab = to === "needsYou" ? 750 : 760;
    const { application, jobs, choose } = await atWork(tab);
    await choose("archived");
    // These runs have no browser to give the first tab back to.
    tabOwners.bindPrimary(tab, application + 1);
    assert.equal(jobs.archivedFrom.has(application), true);
    await choose(to);
    assert.equal(jobs.archivedFrom.has(application), false);
    await jobs.quit();
  });
