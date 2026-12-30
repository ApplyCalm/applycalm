// The turns a phone's call starts, once the person removed the phone (ARCHITECTURE §8): none starts
// any more, those that would follow from the first included, and the computer offers a way to go on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication, recordJob, statusOf } from "@applycalm/core/applications";
import { dueTurn } from "@applycalm/core/fit";
import { startFromWords } from "@applycalm/core/messages";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { type FakeEnd, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { noteMaybeSent } from "@applycalm/core/sent-forms";
import { atHandBack, pageAtPress } from "../../src/main/after-send.ts";
import type { FormTab } from "../../src/main/form-page.ts";
import { tabReaders } from "../../src/main/job-handover.ts";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { phoneAsker } from "../../src/main/asker.ts";
import { askedBy } from "../../src/main/fill-control.ts";
import { type JobRunOptions, jobRuns, nextTurnsOf } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import {
  addSupportCv,
  approvedFill,
  choose,
  confirm,
  JOB,
  LINK,
  ORCHARD,
} from "./approved-fill.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

void test("after restart only the first tab opened for Continue filling can start the turn", () =>
  inWorkspace(async (workspace, folder) => {
    const { options, application } = await setup(workspace, folder, () => assert.fail("No turn"));
    let visit = 0;
    const formTab = (): FormTab | undefined =>
      visit === 0
        ? undefined
        : { address: ORCHARD, visit: [visit, 0], failed: false, held: false, used: false };
    const same = pageAtPress({ runs: jobRuns(options), formTab }, application);
    assert.ok(same());
    visit += 1;
    assert.ok(same(true));
    visit += 1;
    assert.equal(same(true), false);
  }));

for (const change of ["document", "send"])
  void test(`Continue filling stops if the ${change} changes while the turn waits to start`, () =>
    inWorkspace(async (workspace, folder) => {
      const application = await approvedFill(workspace, folder, [ORCHARD]);
      await workspace(noteMaybeSent(application, new URL(ORCHARD).hostname));
      const sent = await workspace(atHandBack(application));
      assert.ok(sent && sent !== "changed");
      const before = await workspace(runsOf(application));
      const { options } = await setup(workspace, folder, () => assert.fail("No fill may start"));
      const runs = sharedRuns({ ...options, changed: () => undefined }, tabReaders(options));
      const queue = oneAtATime();
      const { unlessAtWork, stillCurrent } = nextTurnsOf(runs, queue);
      const next = unlessAtWork(stillCurrent(application));
      let same = true;
      let queued = false;
      const afterSend = { sent, samePage: () => same };
      const runTurn: NextTurns["runTurn"] = async (scope) => {
        const earlier = queue.inTurn(async () => {
          queued = true;
          if (change === "document") same = false;
          else await workspace(noteMaybeSent(application, "another.orchard-lane.example"));
        });
        const starts = next.runTurn(scope);
        await earlier;
        return starts;
      };
      await goOn({ ...next, asks: { ...next.asks, afterSend }, runTurn }, application, LINK, true);
      assert.ok(queued);
      assert.equal((await workspace(runsOf(application))).length, before.length);
      assert.equal(await workspace(statusOf(application)), "needs_you");
    }));

/** The kinds of the events on each run of `application`, with why an ended one ended. */
const notesOf = async (workspace: Workspace, application: number) =>
  (await workspace(runsOf(application))).map(({ events }) =>
    events.flatMap((event) => (event.kind === "ended" ? [event.reason] : [])),
  );

interface Given {
  readonly runs: ReturnType<typeof jobRuns>;
  readonly workspace: Workspace;
  readonly folder: string;
  readonly phone: ReturnType<typeof phoneAsker>;
  readonly remove: () => void;
  readonly changed: number[];
}

/** An allowed phone the test can remove, and turns that each end as `end` says. */
const withPhone = (
  end: (given: Given) => FakeEnd,
  body: (given: Given) => Promise<void>,
  more: Partial<JobRunOptions> = {},
) =>
  inWorkspace(async (workspace, folder) => {
    const changed: number[] = [];
    const { options } = await setup(workspace, folder, () => fakeHarness([], end(given)));
    let allowed = true;
    const given: Given = {
      runs: jobRuns({ ...options, changed: (id) => changed.push(id), ...more }),
      workspace,
      folder,
      phone: phoneAsker(() => allowed, 1),
      remove: () => {
        allowed = false;
      },
      changed,
    };
    await body(given);
  });

/** An application whose job is read and whose site is confirmed, so the fit turn is due. */
async function dueFit({ workspace, folder }: Given) {
  const job = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const application = await workspace(addApplication({ ...job, status: "in_progress" }));
  await workspace(recordJob(folder, application, JOB));
  await confirm(workspace, application, ORCHARD);
  assert.equal(await workspace(dueTurn(application)), "fit");
  return application;
}

for (const start of ["Try again", "an answer"] as const)
  void test(`${start} from a phone removed while its turn works leads to no further turn`, () => {
    let cv = 0;
    let application = 0;
    // The person chooses the CV on the computer while the turn is at work.
    const end = ({ workspace, remove }: Given): FakeEnd => ({
      released: async () => {
        const run = (await workspace(runsOf(application))).at(-1);
        assert.ok(run !== undefined);
        if ((await workspace(dueTurn(application))) !== "fit") return;
        await choose(workspace, application, run.id, cv);
        remove();
      },
    });
    return withPhone(end, async (given) => {
      const { runs, workspace, phone } = given;
      cv = await addSupportCv(workspace);
      application = await dueFit(given);
      const before = (await workspace(runsOf(application))).length;
      const current = askedBy(phone, runs.stillCurrent(application));
      if (start === "Try again") await runs.goOn(application, LINK, undefined, current);
      else await runs.goOnUnlessAtWork(application, LINK, current);
      assert.equal(await workspace(dueTurn(application)), "tailor");
      const notes = await notesOf(workspace, application);
      assert.equal(notes.length, before + 1);
      // The computer's page offers Try again beside this note.
      assert.deepEqual(notes.at(-1), ["stopped"]);
    });
  });

void test("Not this site from a phone removed while the agent looks again leads to no further turn", () =>
  withPhone(
    ({ remove }) => ({ released: async () => remove() }),
    async (given) => {
      const { runs, workspace, phone } = given;
      await addSupportCv(workspace);
      const application = await dueFit(given);
      const before = (await workspace(runsOf(application))).length;
      const turn = words(LINK);
      const scope = { application, link: LINK, turn, tools: emptyServer, allowed: phone.still };
      await runs.turnThenFit(scope);
      const notes = await notesOf(workspace, application);
      assert.equal(notes.length, before + 1);
      assert.deepEqual(notes.at(-1), ["stopped"]);
    },
  ));

void test("Try again from a phone removed during the search starts no turn on the page it found", () =>
  withPhone(
    ({ remove }) => ({
      finds: [[LINK]],
      says: LINK,
      released: async () => remove(),
    }),
    async ({ runs, workspace, phone }) => {
      const application = await workspace(startFromWords("Orchard Lane, support engineer"));
      const current = askedBy(phone, runs.stillCurrent(application));
      await runs.goOn(application, null, { recipient: { searchModel: null } }, current);
      assert.deepEqual(await notesOf(workspace, application), [["stopped"]]);
      assert.equal(await workspace(dueTurn(application)), "job");
    },
  ));

void test("a choice kept for a phone removed before its turn starts leaves Try again on the computer", () =>
  withPhone(
    () => assert.fail("No turn may start"),
    async (given) => {
      const { runs, workspace, phone, remove, changed } = given;
      const cv = await addSupportCv(workspace);
      const application = await dueFit(given);
      const run = await workspace(startRun(application, "codex"));
      await choose(workspace, application, run, cv);
      await workspace(endRun(run, "ended"));
      const current = askedBy(phone, runs.stillCurrent(application));
      const goes = runs.goOnUnlessAtWork(application, LINK, current);
      remove();
      await goes;
      assert.deepEqual((await notesOf(workspace, application)).at(-1), ["stopped"]);
      assert.equal(changed.includes(application), true);
    },
  ));

void test("a fill that a removed phone's choice made due keeps its Hand back and gets no note", () =>
  withPhone(
    () => assert.fail("No turn may start"),
    async ({ runs, workspace, folder, phone, remove }) => {
      const application = await approvedFill(workspace, folder, [ORCHARD]);
      assert.equal(await workspace(dueTurn(application)), "fill");
      const current = askedBy(phone, runs.stillCurrent(application));
      const goes = runs.goOnUnlessAtWork(application, LINK, current);
      remove();
      await goes;
      assert.deepEqual((await notesOf(workspace, application)).flat(), []);
    },
  ));
