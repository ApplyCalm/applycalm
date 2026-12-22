// A turn asked for before the person's Send it takes no tab after it. A fill ends as Take control
// ends it, before its harness has the task, so the person hands back. A job link's turn ends as
// stopped and reads nothing of the page they drive, such as the employer's reply (Next 335).
import assert from "node:assert/strict";
import { once } from "node:events";
import { join } from "node:path";
import { type HeldForm, holdForm, sendForm } from "@applycalm/browser-engine/held";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { mayPost, watchPresses } from "@applycalm/browser-engine/presses";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber } from "effect";
import type { WebContents } from "electron";
import { answeredAtWork } from "../../src/main/fill-control.ts";
import { stoppedBySend } from "../../src/main/job-browser.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { jobTurnOf } from "../../src/main/job-next.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import {
  type Driven,
  type Runs,
  sentByPerson,
  takeControl,
  watchFill,
} from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { MOVE, outcomeOf, READ, REPLY, replyPage, runsOnTab } from "./tab-read-after.ts";

/** The cases of a Send it after a turn was asked for, each in its own folder. */
export async function sentAfterAsking(page: WebContents, folder: string, local: readonly string[]) {
  await fillAskedBefore(page, join(folder, "fill"));
  await fillQueuedBefore(page, join(folder, "fill-moved"));
  await cancelledLeavesOthers(page, join(folder, "others"));
  await answerAskedBefore(page, join(folder, "answer"));
  await linkAskedBefore(page, join(folder, "link"));
  await sentDuringLinkTurn(page, join(folder, "link-work"), local);
  await sentAsLinkStarts(page, join(folder, "link-start"));
  await staleCallStopsNoNewer(page, join(folder, "link-stale"));
  await sentAsLinkWaits(page, join(folder, "link-waits"), local);
}

/** How the last run of `application` ended, if it did: "sentForm" where Send it stopped it. */
async function lastEnd(workspace: Workspace, application: number) {
  const run = (await workspace(runsOf(application))).at(-1);
  const end = run?.events.find((event) => event.kind === "ended");
  return end?.sentForm === true ? "sentForm" : end?.reason;
}

/** A new application whose fill is due, and its runs on the host's tab, whose harness counts. */
async function dueOnTab(
  page: WebContents,
  folder: string,
  harness: () => ReturnType<typeof fakeHarness>,
  wrap?: (reader: PageReader) => PageReader,
) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const count = { started: 0 };
  const made = () => {
    count.started += 1;
    return harness();
  };
  const { runs, readers } = runsOnTab(page, folder, made, wrap);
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

/**
 * A fill still queued as the person moves the tab from the browser bar ends as Take control ends
 * it: no turn drove the tab yet, and the page is the one they went to (Next 103).
 */
async function fillQueuedBefore(page: WebContents, folder: string) {
  const due = await dueOnTab(page, folder, () => fakeHarness([READ]));
  const { application, runs, turns } = due;
  const queued = turns.next.runTurn(await fillingTurn(turns.next, application, LINK));
  await takeControl(runs);
  await queued;
  const ran = { ...(await due.done()), control: runs.control.get(application)?.owner };
  assert.deepEqual(ran, { started: 0, end: "tookControl", control: "person" });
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
    if (cancels === "move") await takeControl(runs);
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

/** An answer given while a form is held can no longer release it once the person sends that form. */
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
  assert.deepEqual(await due.done(), { started: 0, end: "sentForm" });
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
    assert.deepEqual(await due.done(), { started: 1, end: "sentForm" });
    assert.ok(!heard.map(outcomeOf).some((outcome) => outcome.includes(REPLY)));
  } finally {
    await reply.close();
  }
}

/**
 * A Send it as a job link's harness starts, before it hands the agent the task, keeps the form
 * the person sends: the turn drops no form and ends as stopped, so the press lets the form go.
 */
async function sentAsLinkStarts(page: WebContents, folder: string) {
  const answers: boolean[] = [];
  const forms: string[] = [];
  const watch = {
    takes: () => true,
    held: (form: HeldForm) => {
      forms.push(form.id);
    },
    ended: () => undefined,
  };
  holdForm(
    page,
    {
      id: -3,
      url: LINK,
      method: "POST",
      resourceType: "mainFrame",
      referrer: "",
      timestamp: Date.now(),
      uploadData: [],
    },
    ({ cancel }) => answers.push(cancel),
    watch,
  );
  const sends = Promise.withResolvers<() => void>();
  const starts = async () => (await sends.promise)();
  const due = await dueOnTab(page, folder, () => fakeHarness([READ], { waits: true, starts }));
  const { application, runs, turns } = due;
  sends.resolve(() => sentByPerson(runs, application));
  const turn = jobTurnOf(turns.next, application, LINK);
  await turns.next.runTurn({ application, link: LINK, turn });
  assert.deepEqual(await due.done(), { started: 1, end: "sentForm" });
  // The press lets the form go once its note is written, after the harness started.
  assert.equal(sendForm(forms[0] ?? ""), true);
  assert.deepEqual(answers, [false]);
}

/** A call of a job link's turn still on its way once a newer turn works stops no newer turn. */
async function staleCallStopsNoNewer(page: WebContents, folder: string) {
  const due = await dueOnTab(page, folder, () => fakeHarness([]));
  const { application, runs, turns } = due;
  const [old, newer] = [Effect.runFork(Effect.never), Effect.runFork(Effect.never)];
  runs.working.set(application, newer);
  const turn = jobTurnOf(turns.next, application, LINK);
  const sent = { application, link: LINK, turn, unsent: () => false };
  assert.equal(stoppedBySend(runs, sent, old), true);
  assert.equal(runs.stoppedBy.has(newer), false);
  runs.working.delete(application);
  await Effect.runPromise(Effect.all([Fiber.interrupt(old), Fiber.interrupt(newer)]));
  await due.done();
}

/** Scrolls the page down, an act a job link's turn may take without its site confirmed. */
const SCROLL = {
  name: "ac_browser_act",
  arguments: { action: { kind: "scroll", direction: "down" } },
};
/** The title of the page the reply server serves at every address. */
const APPLIED = "Applied";

/** What a job link's harness calls, in order, and the job link its turn opens. */
interface LinkCalls {
  readonly calls: readonly { readonly name: string; readonly arguments: object }[];
  readonly link: string;
}
/**
 * Puts the person's Send it at one point of what a job link's turn does with its reader, and keeps
 * what the read or act there gave, to show it worked.
 */
type PressAt = (reader: PageReader, press: () => void, keep: (gave: unknown) => void) => PageReader;

/** Send it as a move's step waits for the tab. */
const beforeMove: PressAt = (reader, press) => ({
  ...reader,
  inTurn: async (step) => {
    press();
    return reader.inTurn(step);
  },
});
/** Send it once a read has read the page. */
const afterRead: PressAt = (reader, press, keep) => ({
  ...reader,
  snapshot: async () => {
    const read = await reader.snapshot();
    keep(read);
    press();
    return read;
  },
});
/** Send it once a move's step has ended. */
const afterMove: PressAt = (reader, press) => ({
  ...reader,
  inTurn: async (step) => {
    const done = await reader.inTurn(step);
    press();
    return done;
  },
});
/** Send it as an act asks for the tab's turn. */
const beforeAct: PressAt = (reader, press, keep) => ({
  ...reader,
  inRead: async (use) => {
    press();
    const done = await reader.inRead(use);
    keep(done);
    return done;
  },
});
/** Send it once an act's pass through the tab's turn has ended. */
const afterAct: PressAt = (reader, press, keep) => ({
  ...reader,
  inRead: async (use) => {
    const done = await reader.inRead(use);
    keep(done);
    press();
    return done;
  },
});
/** Send it as the turn's tools open the tab, before its harness starts. */
const atToolsUp: PressAt = (reader, press) => {
  press();
  return reader;
};

/**
 * Send it as a job link's turn moves, acts, reads or starts leaves the person's page alone: what
 * waited for the tab does nothing to it, and its agent hears nothing of the page after the press.
 */
async function sentAsLinkWaits(page: WebContents, folder: string, local: readonly string[]) {
  const reply = await replyPage(local);
  try {
    await page.loadURL(reply.address);
    await moveWaits(page, join(folder, "move"), reply.address);
    await actWaits(page, join(folder, "act"));
    await actEnds(page, folder);
    await readEndsAfter(page, join(folder, "read"));
    await moveEndsAfter(page, join(folder, "moved"), reply.address);
    await toolsUpAfter(page, join(folder, "up"));
  } finally {
    await reply.close();
  }
}

/** A move that waits for the tab as Send it lands loads nothing over the person's page. */
async function moveWaits(page: WebContents, folder: string, address: string) {
  const turn = { calls: [MOVE], link: `${address}moved` };
  const moved = await linkWaits(page, folder, turn, beforeMove);
  assert.equal(moved.end, "sentForm");
  assert.equal(page.getURL(), address);
}

/**
 * An act that waits for the tab as Send it lands is refused in the tab's turn as the person's, so
 * it doesn't run. Its agent may never hear that, as the stop can close its tools first.
 */
async function actWaits(page: WebContents, folder: string) {
  const ran: unknown[] = [];
  const before: PressAt = (reader, press) => ({
    ...reader,
    inRead: async (use) => {
      press();
      const done = await reader.inRead(use).catch((cause: unknown) => {
        ran.push(cause);
        throw cause;
      });
      ran.push(done);
      return done;
    },
  });
  const acted = await linkWaits(page, folder, { calls: [READ, SCROLL, READ], link: LINK }, before);
  assert.equal(acted.end, "sentForm");
  assert.deepEqual(
    ran.map((done) => done instanceof PersonsTab),
    [true],
  );
}

/**
 * An act on a page its turn never read, which skips the check in the tab's turn, and an act that
 * ends after Send it, each end the turn as the person's, so its agent gets no further.
 */
async function actEnds(page: WebContents, folder: string) {
  const unread = await linkWaits(
    page,
    join(folder, "unread"),
    { calls: [SCROLL], link: LINK },
    beforeAct,
  );
  assert.deepEqual({ end: unread.end, gave: unread.gave }, { end: "sentForm", gave: [undefined] });
  const acts = { calls: [READ, SCROLL], link: LINK };
  const after = await linkWaits(page, join(folder, "acted"), acts, afterAct);
  assert.deepEqual(
    { end: after.end, gave: after.gave },
    { end: "sentForm", gave: [{ acted: true }] },
  );
}

/** A read that ends after Send it tells its agent nothing of the page. */
async function readEndsAfter(page: WebContents, folder: string) {
  const read = await linkWaits(page, folder, { calls: [READ, READ], link: LINK }, afterRead);
  assert.equal(read.end, "sentForm");
  assert.match(JSON.stringify(read.gave), new RegExp(REPLY));
  assert.deepEqual(
    read.outcomes().filter((said) => said.includes(REPLY)),
    [],
  );
}

/** A move that ends after Send it tells its agent nothing of the page it opened. */
async function moveEndsAfter(page: WebContents, folder: string, address: string) {
  const turn = { calls: [MOVE, READ], link: `${address}moved` };
  const moved = await linkWaits(page, folder, turn, afterMove);
  assert.equal(moved.end, "sentForm");
  assert.equal(page.getURL(), turn.link);
  assert.deepEqual(
    moved.outcomes().filter((said) => said === APPLIED),
    [],
  );
}

/** A job link's turn whose tools come up as Send it lands starts no harness. */
async function toolsUpAfter(page: WebContents, folder: string) {
  const turn = await linkWaits(page, folder, { calls: [READ], link: LINK }, atToolsUp);
  assert.deepEqual({ started: turn.started, end: turn.end }, { started: 0, end: "sentForm" });
}

/**
 * A job link's turn to `turn.link` whose harness makes its `calls` and never ends by itself, with
 * the person's Send it once where `at` puts it. Gives how many times its harness started, how
 * the turn's run ended, what the reads or acts at `at` gave and what its agent heard.
 */
async function linkWaits(page: WebContents, folder: string, turn: LinkCalls, at: PressAt) {
  const { calls, link } = turn;
  const pressing: { press?: () => void } = {};
  const press = () => {
    pressing.press?.();
    delete pressing.press;
  };
  const heard: FakeReply[] = [];
  const gave: unknown[] = [];
  const keep = (done: unknown) => {
    gave.push(done);
  };
  const harness = () =>
    fakeHarness([...calls], { waits: true }, undefined, async (said) => {
      heard.push(said);
    });
  const due = await dueOnTab(page, folder, harness, (reader) => at(reader, press, keep));
  const { application, runs, turns } = due;
  pressing.press = () => sentByPerson(runs, application);
  await turns.next.runTurn({ application, link, turn: jobTurnOf(turns.next, application, link) });
  return { ...(await due.done()), gave, outcomes: () => heard.map(outcomeOf) };
}
