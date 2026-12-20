// A turn asked for before the person's Send it takes no tab after it. A fill ends as Take control
// ends it, before its harness has the task, so the person hands back. A job link's turn ends as
// stopped and reads nothing of the page they drive, such as the employer's reply (Next 335).
import assert from "node:assert/strict";
import { join } from "node:path";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import type { WebContents } from "electron";
import { answeredAtWork } from "../../src/main/fill-control.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { jobTurnOf } from "../../src/main/job-next.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { type Runs, sentByPerson } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { outcomeOf, READ, REPLY, replyPage, runsOnTab } from "./tab-read-after.ts";

/** The cases of a Send it after a turn was asked for, each in its own folder. */
export async function sentAfterAsking(page: WebContents, folder: string, local: readonly string[]) {
  await fillAskedBefore(page, join(folder, "fill"));
  await answerAskedBefore(page, join(folder, "answer"));
  await linkAskedBefore(page, join(folder, "link"));
  await sentDuringLinkTurn(page, join(folder, "link-work"), local);
}

/** How the last run of `application` ended, if it did. */
async function lastEnd(workspace: Workspace, application: number) {
  const run = (await workspace(runsOf(application))).at(-1);
  return run?.events.find((event) => event.kind === "ended")?.reason;
}

/** A new application whose fill is due, and its runs on the host's tab, whose harness counts. */
async function dueOnTab(
  page: WebContents,
  folder: string,
  harness: () => ReturnType<typeof fakeHarness>,
) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const count = { started: 0 };
  const { runs, readers } = runsOnTab(page, folder, () => {
    count.started += 1;
    return harness();
  });
  const turns = nextTurnsOf(runs, oneAtATime());
  const done = async () => {
    await (await readers.readerFor(application)).close();
    tabOwners.forgetOwner(application);
    return { started: count.started, end: await lastEnd(workspace, application) };
  };
  return { application, runs, turns, done };
}

/**
 * A fill an answer or Try again asked for, which starts after the person's Send it, ends as
 * Take control ends it, before its harness has the task, so the person hands back.
 */
async function fillAskedBefore(page: WebContents, folder: string) {
  for (const way of ["answer", "retry"] as const) {
    const due = await dueOnTab(page, join(folder, way), () => fakeHarness([READ]));
    const { application, runs, turns } = due;
    const current = turns.stillCurrent(application);
    sentByPerson(runs, application);
    const fill = await fillingTurn(turns.next, application, LINK);
    const asked = way === "answer" ? turns.unlessAtWork(current) : turns.retry(current);
    await asked.runTurn(fill);
    const ran = { ...(await due.done()), control: runs.control.get(application)?.owner };
    assert.deepEqual(ran, { started: 0, end: "tookControl", control: "person" }, way);
  }
}

/** An answer given while a form is held starts no fill once the person sends that form. */
async function answerAskedBefore(page: WebContents, folder: string) {
  const due = await dueOnTab(page, folder, () => fakeHarness([]));
  const { application, runs, turns } = due;
  runs.control.set(application, { owner: "held" });
  answeredAtWork(runs, application, turns.stillCurrent(application));
  const releases = (at: Runs) => at.control.get(application)?.answer?.();
  assert.equal(releases(runs), true);
  sentByPerson(runs, application);
  assert.equal(releases(runs), false);
  await due.done();
}

/** A job link's turn Try again asked for, which starts after the person's Send it, starts no harness. */
async function linkAskedBefore(page: WebContents, folder: string) {
  const due = await dueOnTab(page, folder, () => fakeHarness([READ]));
  const { application, runs, turns } = due;
  const current = turns.stillCurrent(application);
  sentByPerson(runs, application);
  await turns
    .retry(current)
    .runTurn({ application, link: LINK, turn: jobTurnOf(turns.next, application, LINK) });
  assert.deepEqual(await due.done(), { started: 0, end: "byPerson" });
}

/**
 * A Send it as a job link's harness takes its task ends the turn as stopped, and its read gives
 * nothing of the page the person drives. The harness never ends by itself, so the stop ends it.
 */
async function sentDuringLinkTurn(page: WebContents, folder: string, local: readonly string[]) {
  const reply = await replyPage(local);
  try {
    await page.loadURL(reply.address);
    const heard: FakeReply[] = [];
    // Send it is pressed once the harness has the task, on the application made for it.
    const sends = Promise.withResolvers<() => void>();
    const due = await dueOnTab(page, folder, () =>
      fakeHarness(
        [READ],
        { waits: true },
        async () => (await sends.promise)(),
        async (said) => {
          heard.push(said);
        },
      ),
    );
    const { application, runs, turns } = due;
    sends.resolve(() => sentByPerson(runs, application));
    await turns.next.runTurn({
      application,
      link: LINK,
      turn: jobTurnOf(turns.next, application, LINK),
    });
    assert.deepEqual(await due.done(), { started: 1, end: "byPerson" });
    assert.ok(!heard.map(outcomeOf).some((outcome) => outcome.includes(REPLY)));
  } finally {
    await reply.close();
  }
}
