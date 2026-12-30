// A turn asked for before the person moves the tab, or sends the form in it, takes no tab after it
// and stops no other application's turn. A tab that is already theirs stops the agent when they use
// it (Next 103, 228).
import assert from "node:assert/strict";
import { once } from "node:events";
import { join } from "node:path";
import { handedTo, pageEmptied } from "@applycalm/browser-engine/page-owners";
import { mayPost, watchPresses } from "@applycalm/browser-engine/presses";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber } from "effect";
import type { WebContents } from "electron";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { jobTurnOf } from "../../src/main/job-next.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import {
  type Driven,
  givePersonTab,
  type Runs,
  sentByPerson,
  watchFill,
} from "../../src/main/job-tools.ts";
import { takeControl } from "../../src/main/take-control.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { READ, runsOnTab } from "./tab-read-after.ts";

/** The cases of a tab the person moves or uses, each in its own folder. */
export async function movedAfterAsking(page: WebContents, folder: string) {
  await fillQueuedBefore(page, join(folder, "fill-moved"));
  await cancelledLeavesOthers(page, join(folder, "others"));
  await usesHeldTab(page, join(folder, "held-tab"));
}

/** How the last run of `application` ended, if it did: "sentForm" where Send it stopped it. */
async function lastEnd(workspace: Workspace, application: number) {
  const run = (await workspace(runsOf(application))).at(-1);
  const end = run?.events.find((event) => event.kind === "ended");
  return end?.sentForm === true ? "sentForm" : end?.reason;
}

/** A new application whose fill is due, and its runs on the host's tab, whose harness counts. */
export async function dueOnTab(
  page: WebContents,
  folder: string,
  harness: () => ReturnType<typeof fakeHarness>,
  wrap?: (reader: PageReader) => PageReader,
) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  // The host opened the page here for this application, as its agent does.
  pageEmptied(page);
  handedTo(page, application);
  tabOwners.bindPrimary(page.id, application);
  const count = { started: 0 };
  const made = () => {
    count.started += 1;
    return harness();
  };
  const { runs, readers } = runsOnTab(page, folder, made, wrap);
  const turns = nextTurnsOf(runs, oneAtATime());
  const done = async () => {
    await (await readers.readerFor(application, page, AbortSignal.abort())).close();
    tabOwners.forgetOwner(application);
    return { started: count.started, end: await lastEnd(workspace, application) };
  };
  return { application, runs, turns, done };
}

/**
 * A fill asked for and not yet started as the person moves the tab from the browser bar ends as
 * Take control ends it: no turn drove the tab yet, and the page is the one they went to (Next 103).
 */
async function fillQueuedBefore(page: WebContents, folder: string) {
  for (const at of ["queued", "asked"] as const) {
    const due = await dueOnTab(page, join(folder, at), () => fakeHarness([READ]));
    const { application, runs, turns } = due;
    const current = turns.stillCurrent(application);
    const fill = await fillingTurn(turns.next, application, LINK);
    // The person's answer is saved before its fill is queued, and they may move the tab meanwhile.
    if (at === "asked") await takeControl(runs, { tab: page.id });
    const queued = turns.retry(current).runTurn(fill);
    if (at === "queued") await takeControl(runs, { tab: page.id });
    await queued;
    const ran = { ...(await due.done()), control: runs.control.get(application)?.owner };
    assert.deepEqual(ran, { started: 0, end: "tookControl", control: "person" }, at);
  }
}

/**
 * The tab is the person's as a form is held, and the turn goes on. A move of theirs from the browser
 * bar, or their Send it, then stops what the agent still does in it.
 */
async function usesHeldTab(page: WebContents, folder: string) {
  for (const [name, use] of [
    ["bar", (runs: Runs) => takeControl(runs, { tab: page.id })],
    ["send", (runs: Runs, application: number) => sentByPerson(runs, application)],
  ] as const) {
    const due = await dueOnTab(page, join(folder, name), () => fakeHarness([]));
    const { application, runs } = due;
    const driven = watchFill(runs, application);
    driven.run = 1;
    givePersonTab(runs, application);
    const before = driven.owner.taken.aborted;
    await use(runs, application);
    const after = { stops: driven.owner.taken.aborted, ended: driven.stopped };
    assert.deepEqual({ before, ...after }, { before: false, stops: true, ended: undefined }, name);
    driven.owner.stop();
    runs.driven.delete(application);
    await due.done();
  }
}

/** A turn the person cancelled while it was queued stops nothing of another application at work. */
async function cancelledLeavesOthers(page: WebContents, folder: string) {
  watchPresses(page, Date.now);
  const link = { started: 0, end: "sentForm", control: undefined };
  const fill = { started: 0, end: "tookControl", control: "person" };
  const ways = [
    { cancels: "move", asks: "fill", drives: false, ran: fill },
    { cancels: "send", asks: "fill", drives: true, ran: fill },
    { cancels: "send", asks: "link", drives: true, ran: link },
  ] as const;
  for (const { cancels, asks, drives, ran } of ways) {
    const name = `${cancels}-${asks}`;
    const due = await dueOnTab(page, join(folder, name), () => fakeHarness([READ]));
    const { application, runs, turns } = due;
    const other = application + 1;
    const atWork = Effect.runFork(Effect.never);
    runs.working.set(other, atWork);
    const driven = drives ? watchFill(runs, other) : undefined;
    const current = turns.stillCurrent(other);
    const queued = turns.next.runTurn(
      asks === "fill"
        ? await fillingTurn(turns.next, application, LINK)
        : { application, link: LINK, turn: jobTurnOf(turns.next, application, LINK) },
    );
    if (cancels === "move") await takeControl(runs, { tab: page.id });
    else sentByPerson(runs, application);
    await queued;
    const left = {
      stopped: runs.stoppedBy.has(atWork) || atWork.pollUnsafe() !== undefined,
      persons: driven?.owner.isPersons() ?? false,
      current: current(),
    };
    assert.deepEqual(left, { stopped: false, persons: false, current: true }, name);
    if (driven !== undefined) await takesByPress(page, driven, name);
    runs.working.delete(other);
    await Effect.runPromise(Fiber.interrupt(atWork));
    assert.deepEqual(
      { ...(await due.done()), control: runs.control.get(application)?.owner },
      ran,
      name,
    );
  }
}

/** The press that takes the tab from the turn that has `driven` still counts for no form. */
async function takesByPress(page: WebContents, driven: Driven, name: string) {
  const taken = once(driven.owner.taken, "abort");
  page.sendInputEvent({ type: "mouseDown", x: 1, y: 1, button: "left", clickCount: 1 });
  await taken;
  assert.equal(mayPost(page, Date.now()), false, name);
  driven.owner.stop();
}
