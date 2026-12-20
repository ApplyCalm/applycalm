// A turn asked for before the person's Send it takes no tab after it. A fill ends as Take control
// ends it, before its harness has the task, so the person hands back. A job link's turn ends as
// stopped and reads nothing of the page they drive, such as the employer's reply (Next 335).
import assert from "node:assert/strict";
import { join } from "node:path";
import { type HeldForm, holdForm, sendForm } from "@applycalm/browser-engine/held";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { Effect, Fiber, Schema } from "effect";
import type { WebContents } from "electron";
import { answeredAtWork } from "../../src/main/fill-control.ts";
import { stoppedBySend } from "../../src/main/job-browser.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { jobTurnOf } from "../../src/main/job-next.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { type Runs, sentByPerson } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { MOVE, outcomeOf, READ, REPLY, replyPage, runsOnTab } from "./tab-read-after.ts";

/** The cases of a Send it after a turn was asked for, each in its own folder. */
export async function sentAfterAsking(page: WebContents, folder: string, local: readonly string[]) {
  await fillAskedBefore(page, join(folder, "fill"));
  await answerAskedBefore(page, join(folder, "answer"));
  await linkAskedBefore(page, join(folder, "link"));
  await sentDuringLinkTurn(page, join(folder, "link-work"), local);
  await sentAsLinkStarts(page, join(folder, "link-start"));
  await staleCallStopsNoNewer(page, join(folder, "link-stale"));
  await sentAsLinkWaits(page, join(folder, "link-waits"), local);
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
  assert.deepEqual(await due.done(), { started: 1, end: "byPerson" });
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
/** Whether an act the agent heard of ran. A hidden tab shows no scroll, so its answer tells. */
const Acted = Schema.Struct({ structuredContent: Schema.Struct({ acted: Schema.Literal(true) }) });

/**
 * A move or an act of a job link's turn that waits for the tab as Send it lands does nothing to
 * the page the person drives: the move loads nothing over it and the act doesn't run.
 */
async function sentAsLinkWaits(page: WebContents, folder: string, local: readonly string[]) {
  const reply = await replyPage(local);
  try {
    await page.loadURL(reply.address);
    const moved = `${reply.address}moved`;
    const move = await linkWaits(
      page,
      join(folder, "move"),
      { calls: [MOVE], link: moved },
      "inTurn",
    );
    assert.deepEqual(move, { end: "byPerson", acted: false });
    assert.equal(page.getURL(), reply.address);
    const acts = { calls: [READ, SCROLL, READ], link: LINK };
    const act = await linkWaits(page, join(folder, "act"), acts, "inRead");
    assert.deepEqual(act, { end: "byPerson", acted: false });
  } finally {
    await reply.close();
  }
}

/**
 * A job link's turn to `turn.link` whose harness makes its `calls` and never ends by itself. The person
 * presses Send it as the first call waits for the tab by `way`. Gives how the turn's run ended
 * and whether any act ran.
 */
async function linkWaits(
  page: WebContents,
  folder: string,
  turn: { readonly calls: readonly { name: string; arguments: object }[]; readonly link: string },
  way: "inTurn" | "inRead",
) {
  const { calls, link } = turn;
  const at: { press?: () => void } = {};
  const heard: FakeReply[] = [];
  const wrap = (reader: PageReader): PageReader => ({
    ...reader,
    [way]: async (step: never) => {
      at.press?.();
      delete at.press;
      return reader[way](step);
    },
  });
  const harness = () =>
    fakeHarness([...calls], { waits: true }, undefined, async (said) => {
      heard.push(said);
    });
  const due = await dueOnTab(page, folder, harness, wrap);
  const { application, runs, turns } = due;
  at.press = () => sentByPerson(runs, application);
  await turns.next.runTurn({ application, link, turn: jobTurnOf(turns.next, application, link) });
  const { end } = await due.done();
  return { end, acted: heard.some(({ reply }) => Schema.is(Acted)(reply.result)) };
}
