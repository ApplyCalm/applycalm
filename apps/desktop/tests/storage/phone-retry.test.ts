// When a phone's Try again may start a turn (ARCHITECTURE §8): never one that takes the tab while
// the person has it or a form waits for their Send it, asked again just before the turn starts.
import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { addApplication, recordJob } from "@applycalm/core/applications";
import { askApproval, endTurn } from "@applycalm/core/approvals";
import { handOff } from "@applycalm/core/fill";
import { dueTurn } from "@applycalm/core/fit";
import { noteHeld, noteHeldEnded } from "@applycalm/core/held-forms";
import { startFromWords } from "@applycalm/core/messages";
import { tabWithPerson } from "@applycalm/core/resume";
import { endRun, leftUndone, runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { Refused } from "../../src/main/asker.ts";
import { type Current, jobRuns } from "../../src/main/job-run.ts";
import { phoneTries } from "../../src/main/phone-retry.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { approvedFill, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";
import { viewOf } from "./phone-view.ts";

const READY = { reason: "ready_to_submit", message: "Read the form and press Submit." } as const;

/** A request of a phone the person allows, which stands while `stands` says so. */
const asked = (stands = () => true): Current =>
  Object.assign(() => stands(), { unsent: () => true, allowed: () => true });

/** An application whose fill failed, so the page and the phone have Try again. */
async function failedFill(workspace: Workspace, folder: string): Promise<number> {
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const fill = await workspace(startRun(application, "codex"));
  await workspace(endRun(fill, "failed", { kind: "ended", reason: "stopped" }));
  return application;
}

/** Another application, whose form the agent handed over as ready to submit. */
async function readyForm(workspace: Workspace, folder: string): Promise<number> {
  const { application } = await setup(workspace, folder, () => fakeHarness([]));
  const run = await workspace(startRun(application, "codex"));
  await workspace(handOff(run, READY));
  await workspace(endRun(run, "ended"));
  return application;
}

/** The tab as the test sets it: the last one that used it, whether a form is held, and whose it is. */
function theTab(workspace: Workspace, user?: number) {
  const tab = { user, formHeld: false, persons: [] as readonly number[] };
  const services = {
    workspace,
    held: { any: () => tab.formHeld, formsOf: () => new Set<string>() },
    runs: { tabUser: () => tab.user, personHasTab: (id: number) => tab.persons.includes(id) },
  };
  return { tab, services };
}

void test("a phone's Try again is refused once the person has the tab", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await failedFill(workspace, folder);
    const { services } = theTab(workspace, application);
    const tries = async () => phoneTries(services, await viewOf(workspace, application), asked());
    assert.equal((await tries())(), true);
    const taken = await workspace(startRun(application, "codex"));
    await workspace(endRun(taken, "failed", { kind: "ended", reason: "tookControl" }));
    await assert.rejects(tries(), Refused);
  }));

void test("a form of any application held after a phone pressed Try again keeps the tab", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await failedFill(workspace, folder);
    const { tab, services } = theTab(workspace, application);
    const view = await viewOf(workspace, application);
    const { stands, tabFree } = await phoneTries(services, view, asked());
    const free = async () => [await stands?.(), tabFree?.()];
    assert.deepEqual(await free(), [true, true]);
    // The held form can be a third application's, in a tab of its own.
    tab.formHeld = true;
    assert.deepEqual(await free(), [false, false]);
    await assert.rejects(phoneTries(services, view, asked()), Refused);
  }));

void test("what the person took after a phone pressed Try again keeps its turn from starting", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await failedFill(workspace, folder);
    const other = await failedFill(workspace, folder);
    const { tab, services } = theTab(workspace, other);
    const { stands } = await phoneTries(services, await viewOf(workspace, application), asked());
    assert.equal(await stands?.(), true);
    // Taken before a run began, so no run tells of it.
    tab.persons = [other];
    assert.equal(await stands?.(), false);
    tab.persons = [];
    const run = await workspace(startRun(other, "codex"));
    await workspace(handOff(run, READY));
    await workspace(endRun(run, "ended"));
    assert.equal(await stands?.(), false);
  }));

void test("after a plain Stop the tab is free, until the person takes it again", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await failedFill(workspace, folder);
    const { tab, services } = theTab(workspace, application);
    const stopped = await workspace(startRun(application, "codex"));
    await workspace(endRun(stopped, "failed", { kind: "ended", reason: "byPerson" }));
    const tries = async () => phoneTries(services, await viewOf(workspace, application), asked());
    assert.equal(await (await tries()).stands?.(), true);
    // Taken after their Hand back and before its run began.
    tab.persons = [application];
    await assert.rejects(tries(), Refused);
  }));

void test("a phone's Try again waits while the agent's request does, and is there after their Stop", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await failedFill(workspace, folder);
    const { services } = theTab(workspace, application);
    const run = await workspace(startRun(application, "codex"));
    await workspace(askApproval(run, { asks: "command" }));
    const open = await viewOf(workspace, application, { working: true, turnId: 7 });
    await assert.rejects(phoneTries(services, open, asked()), Refused);
    await workspace(endTurn(run, "failed", { kind: "ended", reason: "byPerson" }));
    const { stands, tabFree } = await phoneTries(
      services,
      await viewOf(workspace, application),
      asked(),
    );
    assert.deepEqual([await stands?.(), tabFree?.()], [true, true]);
  }));

void test("another application's tab the person takes as the turn waits keeps it from starting", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await failedFill(workspace, folder);
    const other = await failedFill(workspace, folder);
    const { tab, services } = theTab(workspace, other);
    const { stands, tabFree } = await phoneTries(
      services,
      await viewOf(workspace, application),
      asked(),
    );
    assert.deepEqual([await stands?.(), tabFree?.()], [true, true]);
    tab.persons = [other];
    assert.equal(tabFree?.(), false);
  }));

void test("a phone's Try again takes no other application's form, and a turn without the tab starts", () =>
  inWorkspace(async (workspace, folder) => {
    const failed = await failedFill(workspace, folder);
    const { services } = theTab(workspace, await readyForm(workspace, folder));
    const tries = async (application: number) =>
      phoneTries(services, await viewOf(workspace, application), asked());
    await assert.rejects(tries(failed), Refused);
    const job = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
    const reads = await workspace(addApplication({ ...job, status: "in_progress" }));
    await workspace(recordJob(folder, reads, JOB));
    await confirm(workspace, reads, ORCHARD);
    const run = await workspace(startRun(reads, "codex"));
    await workspace(handOff(run, READY));
    await workspace(endRun(run, "ended"));
    assert.equal(await workspace(dueTurn(reads)), "fit");
    // The fit turn reads the posting it kept, and leaves the pages of both in the tab alone.
    const { stands, tabFree } = await tries(reads);
    assert.deepEqual([await stands?.(), tabFree?.()], [true, true]);
  }));

const WORDS = "Orchard Lane, support engineer";
const TO_CODEX = { recipient: { searchModel: null } };

void test("the turn of a phone's Try again starts only while the tab is free", () =>
  inWorkspace(async (workspace, folder) => {
    // A search finds nothing here, so no page opens after it.
    const application = await workspace(startFromWords(WORDS));
    const { options } = await setup(workspace, folder, () => fakeHarness([]));
    const runs = jobRuns({ ...options, changed: () => undefined });
    const count = async () => (await workspace(runsOf(application))).length;
    const before = await count();
    const tab = { tabFree: () => true, stands: async () => true };
    // The last asks for the turn no more, as after a later request on the application.
    const none = [{ tabFree: () => false }, { stands: async () => false }, {}];
    for (const [at, taken] of none.entries()) {
      const current = asked(() => at < 2);
      await runs.goOn(application, null, TO_CODEX, Object.assign(current, tab, taken));
      assert.equal(await count(), before);
    }
    await runs.goOn(application, null, TO_CODEX, Object.assign(asked(), tab));
    assert.equal(await count(), before + 1);
  }));

void test("a tab taken as another turn makes way keeps the turn of a phone's Try again from starting", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await workspace(startFromWords(WORDS));
    let free = true;
    const at = Promise.withResolvers<void>();
    // The turn at work ends as it is stopped, and leaves a form for Send it.
    const {
      options,
      application: other,
      link,
    } = await setup(workspace, folder, () =>
      fakeHarness([], {
        released: async (signal) => {
          if (!free) return;
          at.resolve();
          await once(signal, "abort");
          free = false;
        },
      }),
    );
    const runs = jobRuns({ ...options, changed: () => undefined });
    const works = runs.turnThenFit({
      application: other,
      link,
      turn: words(link),
      tools: emptyServer,
    });
    await at.promise;
    const current = Object.assign(asked(), { stands: async () => true, tabFree: () => free });
    await runs.goOn(application, null, TO_CODEX, current);
    await works;
    assert.equal(free, false);
    assert.deepEqual(await workspace(runsOf(application)), []);
  }));

const FORM = "4f0c";

/** What the turn at work leaves on its own run between the last look at the runs and its end. */
const LEAVES = {
  "a form handed over": (_: number, run: number) => handOff(run, READY),
  "a form its page sent": tabWithPerson,
  "a held form that ended": (application: number) =>
    Effect.andThen(
      noteHeld(application, { form: FORM, site: "apply.workable.example" }),
      noteHeldEnded(application, { form: FORM, sent: false }),
    ),
  nothing: () => Effect.void,
};

for (const [what, starts] of [
  ["a form handed over", 0],
  ["a form its page sent", 0],
  ["a held form that ended", 0],
  ["nothing", 1],
] as const)
  void test(`a phone's Try again starts ${String(starts)} turns after ${what} by the turn that makes way`, () =>
    inWorkspace(async (workspace, folder) => {
      const at = Promise.withResolvers<void>();
      let turns = 0;
      const released = async (signal: AbortSignal) => {
        turns += 1;
        if (turns > 1) return;
        at.resolve();
        await once(signal, "abort");
      };
      const given = await setup(workspace, folder, () => fakeHarness([], { released }));
      const { options, link, application: other } = given;
      const application = await workspace(startFromWords(WORDS));
      const runs = jobRuns({ ...options, changed: () => undefined });
      const scope = { application: other, link, turn: words(link), tools: emptyServer };
      const works = runs.turnThenFit(scope);
      await at.promise;
      const { services } = theTab(workspace, other);
      const view = await viewOf(workspace, application, { turnDue: true });
      const { ...tries } = await phoneTries(services, view, asked());
      let looked = false;
      const stands = async () => {
        const stood = (await tries.stands?.()) === true;
        const [run] = await workspace(runsOf(other));
        assert.ok(run !== undefined);
        if (!looked) await workspace(LEAVES[what](other, run.id));
        looked = true;
        return stood;
      };
      await runs.goOn(application, null, TO_CODEX, Object.assign(asked(), tries, { stands }));
      await works;
      const [stopped] = await workspace(runsOf(other));
      const end = stopped?.events.at(-1);
      assert.equal(end?.kind === "ended" && end.reason, "otherApplication");
      assert.equal((await workspace(runsOf(application))).length, starts);
    }));

// The runs are read a moment before the tab is, and a form can be held in between.
for (const during of [
  "a form held",
  "a form held after the last look",
  "a form handed over",
] as const)
  void test(`${during} during a phone's search keeps the page it found from opening`, () =>
    inWorkspace(async (workspace, folder) => {
      const application = await workspace(startFromWords(WORDS));
      const other = await readyForm(workspace, folder);
      const { tab, services } = theTab(workspace);
      const { options } = await setup(workspace, folder, () =>
        fakeHarness([], {
          finds: [[LINK]],
          says: LINK,
          released: async () => {
            if (during === "a form handed over") tab.user = other;
            else tab.formHeld = true;
          },
        }),
      );
      const runs = jobRuns({ ...options, changed: () => undefined });
      const view = await viewOf(workspace, application, { turnDue: true });
      const { ...tries } = await phoneTries(services, view, asked());
      const stands = async () =>
        during === "a form held after the last look" || (await tries.stands?.()) === true;
      await runs.goOn(application, null, TO_CODEX, Object.assign(asked(), tries, { stands }));
      assert.equal(await workspace(dueTurn(application)), "job");
      const [search, ...more] = await workspace(runsOf(application));
      assert.deepEqual(more, []);
      // The computer's page offers Try again beside this note.
      assert.equal(search !== undefined && leftUndone(search), true);
    }));
