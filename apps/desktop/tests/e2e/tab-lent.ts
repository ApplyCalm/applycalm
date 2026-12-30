// Another application's turn has the tab its tools opened while its harness starts. Where the tab
// goes after that turn, and which Send it works, depends on the forms held then, Take control and a
// move out of work (ARCHITECTURE §4.4, council on PR 357).
import assert from "node:assert/strict";
import { join } from "node:path";
import { dropForms, holdForm } from "@applycalm/browser-engine/held";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { runsOf, startRun } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import { BrowserWindow, type WebContents } from "electron";
import { type HeldLines, heldLines } from "../../src/main/held-lines.ts";
import { forgetTab } from "../../src/main/job-cleanup.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { givePersonTab, type Runs, sharedRuns } from "../../src/main/job-tools.ts";
import { takeControl } from "../../src/main/take-control.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { formRequest, newJob } from "./tab-held-close.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";
const SITE = "orchard.example";
const changed = () => undefined;
// No turn here is over while its case runs.
const AT_WORK = new AbortController().signal;
// A harness that fails before its agent has the task, as an unconfirmed provider stops Codex.
const failing = () => fakeHarness([], { fails: new Error("Codex stopped before the turn") });
const STOPPED = /Codex stopped before the turn/;

/** The cases of the tab lent to another application's starting turn, each in its own folder. */
export async function lentTab(page: WebContents, folder: string) {
  await heldWhileLent(page, join(folder, "lent"));
  await childHeldWhileLent(page, join(folder, "child"));
  await leftBeforeOtherStarts(page, join(folder, "left"));
  await takenAsOtherStarts(page, join(folder, "taken"));
  await pressedAsOtherOpens(page, join(folder, "pressed"));
  await lentAsNoteWritten(page, join(folder, "noting"));
  await personsAgain(page, join(folder, "persons"));
  await staysWithOther(page, join(folder, "stays"));
  await staysForTurn(page, join(folder, "turn"));
  await sentBeforeOtherFails(page, join(folder, "sent"));
  await sentDuringOther(page, join(folder, "during"));
  await sentAsLinkFails(page, join(folder, "link"));
}

/**
 * What a turn does with the tab: before its tools open it, and once they have. A turn with
 * `drives` false never drives the tab, as a job link's turn.
 */
interface During {
  readonly drives?: false;
  readonly beforeOpen?: () => void;
  readonly opened?: () => void;
}

/**
 * Turns on the host's tab with the harness `harness` makes, and lines for the forms the tab holds,
 * each on the line `line` gives for its tab.
 */
function turnsOnTab(
  page: WebContents,
  workspace: Workspace,
  folder: string,
  {
    harness,
    line,
  }: { harness: (runs: Runs) => ReturnType<typeof fakeHarness>; line: (tabId: number) => number },
) {
  // Each application the tab passes from or to, as the page is told so their Send it can wait.
  const told: number[] = [];
  const readers = readerManager((application) => told.push(application));
  const runs: Runs = sharedRuns(
    {
      ...startupOptions(page, folder, workspace),
      harness: () => harness(runs),
      changed,
      heldForms: (application, tabId) => held.formsOf(application, tabId),
    },
    readers,
  );
  const held: HeldLines = heldLines({
    workspace,
    lineFor: (tabId) => line(tabId ?? page.id),
    userOf: (tabId) => (tabId === page.id ? readers.currentApplication() : line(tabId)),
    toPerson: (application, tabId) => givePersonTab(runs, application, tabId),
    sends: () => undefined,
    changed,
    failed: (error) => assert.ifError(error),
  });
  const start = (application: number, during: During = {}) =>
    nextTurnsOf(runs, oneAtATime()).next.runTurn({
      application,
      link: LINK,
      turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
      tools: async ({ drive, browser }) => {
        if (during.drives !== false) drive();
        during.beforeOpen?.();
        await browser();
        during.opened?.();
        return serveTools(Layer.empty);
      },
    });
  return { readers, runs, held, start, told };
}

/** Holds a form the page sends on the host's tab, on the line `held` gives it. */
function holdOn(page: WebContents, held: HeldLines, request: number) {
  const answers: boolean[] = [];
  const ids: string[] = [];
  holdForm(page, formRequest(request), ({ cancel }) => answers.push(cancel), {
    takes: () => true,
    held: (form, prior) => {
      ids.push(form.id);
      held.watch.held(form, prior);
    },
    ended: held.watch.ended,
  });
  return { answers, ids, send: (application: number) => held.send(application, ids[0] ?? "") };
}

/** Ends a case: the reader of `application` closes, and the tab is no application's. */
async function leave(
  page: WebContents,
  readers: ReturnType<typeof readerManager>,
  application: number,
) {
  await (await readers.readerFor(application, page, AT_WORK)).close();
  tabOwners.forgetOwner(application);
}

/**
 * A form the page sends as the other application's tools open the tab shows on that turn's line,
 * so the tab stays that application's when its harness fails, and its Send it sends the form.
 */
async function heldWhileLent(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  const other = await workspace(newJob());
  const { readers, held, start } = turnsOnTab(page, workspace, folder, {
    harness: failing,
    line: () => other,
  });
  await readers.readerFor(first, page, AT_WORK);
  let form: ReturnType<typeof holdOn> | undefined;
  const started = start(other, {
    beforeOpen: () => {
      form = holdOn(page, held, -5);
    },
  });
  await assert.rejects(started, STOPPED);
  await form?.send(other);
  assert.deepEqual(form?.answers, [false]);
  assert.equal(tabOwners.ownerOf(page.id), other);
  await leave(page, readers, other);
}

/**
 * A form on another tab of the other application leaves the first tab free to go back after that
 * turn's harness fails, so the first application's form there goes on its Send it.
 */
async function childHeldWhileLent(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  await workspace(startRun(first, "codex"));
  const other = await workspace(newJob());
  const { readers, held, start } = turnsOnTab(page, workspace, folder, {
    harness: failing,
    line: (tabId) => (tabId === page.id ? first : other),
  });
  await readers.readerFor(first, page, AT_WORK);
  const form = holdOn(page, held, -6);
  const child = { id: "child-form", tab: page.id + 1, site: SITE };
  tabOwners.inheritChild(page.id, child.tab);
  await assert.rejects(start(other, { opened: () => held.watch.held(child, undefined) }), STOPPED);
  await form.send(first);
  assert.deepEqual(form.answers, [false]);
  assert.equal(tabOwners.ownerOf(page.id), first);
  held.watch.ended(child, "unsent");
  tabOwners.forget(child.tab);
  await leave(page, readers, first);
}

/** The first application leaves work before the other's turn starts, so the tab stays the other's. */
async function leftBeforeOtherStarts(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  const other = await workspace(newJob());
  const { readers, start } = turnsOnTab(page, workspace, folder, {
    harness: failing,
    line: () => other,
  });
  await readers.readerFor(first, page, AT_WORK);
  forgetTab(readers, first);
  await assert.rejects(start(other), STOPPED);
  assert.equal(tabOwners.ownerOf(page.id), other);
  await leave(page, readers, other);
}

/**
 * The person takes control just as another application's harness hands its agent the task, so
 * that agent never had the tab, which goes back to the first application.
 */
async function takenAsOtherStarts(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  const other = await workspace(newJob());
  let taking: Promise<void> | undefined;
  const harness = (runs: Runs) =>
    fakeHarness([], {
      starts: async () => {
        taking = takeControl(runs, { tab: page.id });
      },
    });
  const { readers, start } = turnsOnTab(page, workspace, folder, { harness, line: () => other });
  await readers.readerFor(first, page, AT_WORK);
  await start(other);
  await taking;
  assert.ok(taking);
  assert.equal(tabOwners.ownerOf(page.id), first);
  await leave(page, readers, first);
}

/** How many notes on the runs of `application` say Send it let a form go. */
export async function letGoNotes(workspace: Workspace, application: number) {
  const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
  return events.filter((event) => event.kind === "heldLetGo").length;
}

/**
 * A tab only the person of the first application used is theirs alone again once a turn failed to
 * start there, the other's or its own, and once it is back at work. So no turn reads what they
 * open there next before Hand back.
 */
async function personsAgain(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const [first, other] = [await workspace(newJob()), await workspace(newJob())];
  const { readers } = turnsOnTab(page, workspace, folder, { harness: failing, line: () => first });
  for (const bind of ["bindPersons", "bindPrimary"] as const)
    for (const starts of [other, first]) {
      tabOwners[bind](page.id, first);
      const before = tabOwners.turnOf(page.id);
      await readers.readerFor(starts, page, AT_WORK);
      assert.equal(tabOwners.turnOf(page.id), starts);
      readers.giveBack(starts);
      const now = () => [tabOwners.ownerOf(page.id), tabOwners.turnOf(page.id)];
      assert.deepEqual(now(), [first, before]);
      tabOwners.leaveOwner(first);
      readers.returns(first);
      assert.deepEqual(now(), [first, before]);
    }
  await leave(page, readers, first);
}

/**
 * A lent tab stays with the application that has it once the first one works in another tab, or
 * once the other's agent had its task there. So no application ever has two.
 */
async function staysWithOther(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const [first, other] = [await workspace(newJob()), await workspace(newJob())];
  const { readers } = turnsOnTab(page, workspace, folder, { harness: failing, line: () => first });
  const window = new BrowserWindow({ show: false });
  const second = window.webContents;
  const lends = async () => {
    await readers.readerFor(first, page, AT_WORK);
    await readers.readerFor(other, page, AT_WORK);
  };
  await lends();
  await readers.readerFor(first, second, AT_WORK);
  readers.giveBack(other);
  const now = () => [page, second].map(({ id }) => tabOwners.ownerOf(id));
  assert.deepEqual(now(), [other, first]);
  // The gone page of one turn hides no other turn's.
  window.destroy();
  assert.equal(readers.readingOn(page.id)?.application, other);
  await leave(page, readers, other);
  tabOwners.forgetOwner(first);
  await lends();
  readers.startEnded(other, true);
  readers.giveBack(other);
  assert.equal(tabOwners.ownerOf(page.id), other);
  await leave(page, readers, other);
}

/**
 * A lent tab stays with the other application also when the first one's turn took another one that
 * it did not bind yet. A form it holds there goes, as a start in its place would drop it, but one
 * goes back with its tab when only the person has another page of the first one.
 */
async function staysForTurn(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const [first, other] = [await workspace(newJob()), await workspace(newJob())];
  await workspace(startRun(first, "codex"));
  const { held } = turnsOnTab(page, workspace, folder, { harness: failing, line: () => first });
  const [turnsNext, personsNext] = [-1, -2];
  const took: number[] = [];
  const readers = readerManager(changed, {
    kept: { turnsTabs: (id) => (id === first ? took : []), turnIn: () => undefined },
    heldForms: (application, tabId) => held.formsOf(application, tabId),
  });
  const fails = async () => {
    await readers.readerFor(first, page, AT_WORK);
    const form = holdOn(page, held, -13);
    await readers.readerFor(other, page, AT_WORK);
    return form;
  };
  try {
    await fails();
    took.push(turnsNext);
    readers.giveBack(other);
    assert.deepEqual([tabOwners.ownerOf(page.id), held.formsOf(first).size], [other, 0]);
    took.pop();
    const form = await fails();
    tabOwners.bindPersons(personsNext, first);
    readers.giveBack(other);
    assert.deepEqual([tabOwners.ownerOf(page.id), [...held.formsOf(first)]], [first, form.ids]);
  } finally {
    dropForms();
    tabOwners.forget(personsNext);
    await leave(page, readers, first);
  }
}

/**
 * The first application's Send it, pressed as the other's tools start to open the tab, sends
 * nothing until the tab is back, as that turn's harness may hand its agent the tab.
 */
async function pressedAsOtherOpens(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  await workspace(startRun(first, "codex"));
  const other = await workspace(newJob());
  const { readers, held, told } = turnsOnTab(page, workspace, folder, {
    harness: failing,
    line: () => first,
  });
  await readers.readerFor(first, page, AT_WORK);
  const form = holdOn(page, held, -7);
  const opening = readers.readerFor(other, page, AT_WORK);
  // Told of both applications as the tab is lent, so the first one's card says why Send it waits.
  assert.deepEqual([told, held.waiting(first)], [[first, first, other], form.ids]);
  await form.send(first);
  await opening;
  assert.deepEqual([form.answers, await letGoNotes(workspace, first)], [[], 0]);
  readers.giveBack(other);
  assert.deepEqual([told.slice(3), held.waiting(first)], [[other, first], []]);
  await form.send(first);
  assert.deepEqual([form.answers, await letGoNotes(workspace, first)], [[false], 1]);
  await leave(page, readers, first);
}

/**
 * The other application's tools open the tab while the first one's Send it writes its note, so
 * the form waits, its note is taken back, and a press once the tab is back sends it.
 */
async function lentAsNoteWritten(page: WebContents, folder: string) {
  const saved = openWorkspace(folder);
  const first = await saved(newJob());
  await saved(startRun(first, "codex"));
  const other = await saved(newJob());
  // The second write is the press's note, after the note that the form was held.
  const writes = { count: 0, opening: Promise.resolve() };
  const lendOnSecond = () => {
    writes.count += 1;
    if (writes.count === 2)
      writes.opening = readers.readerFor(other, page, AT_WORK).then(() => undefined);
  };
  const workspace: Workspace = (effect) => {
    lendOnSecond();
    return saved(effect);
  };
  const { readers, held } = turnsOnTab(page, workspace, folder, {
    harness: failing,
    line: () => first,
  });
  await readers.readerFor(first, page, AT_WORK);
  const form = holdOn(page, held, -8);
  await form.send(first);
  await writes.opening;
  assert.deepEqual([form.answers, await letGoNotes(saved, first)], [[], 0]);
  readers.giveBack(other);
  await form.send(first);
  assert.deepEqual([form.answers, await letGoNotes(saved, first)], [[false], 1]);
  await leave(page, readers, first);
}

/**
 * The other application's form went on its Send it before the first held one on the same tab. A
 * form on its way needs no tab, so the other's failed start gives the tab back for the first's.
 */
async function sentBeforeOtherFails(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  await workspace(startRun(first, "codex"));
  const other = await workspace(newJob());
  await workspace(startRun(other, "codex"));
  const lines = { of: other };
  const { readers, held, start } = turnsOnTab(page, workspace, folder, {
    harness: failing,
    line: () => lines.of,
  });
  await readers.readerFor(other, page, AT_WORK);
  const sent = holdOn(page, held, -9);
  await sent.send(other);
  await readers.readerFor(first, page, AT_WORK);
  assert.deepEqual(held.waiting(other), []);
  lines.of = first;
  const form = holdOn(page, held, -10);
  await assert.rejects(start(other), STOPPED);
  await form.send(first);
  assert.deepEqual(
    [sent.answers, form.answers, tabOwners.ownerOf(page.id)],
    [[false], [false], first],
  );
  await leave(page, readers, first);
}

/**
 * A form the page sends as the other application's tools open the tab gives that turn's tab to the
 * person, and its Send it sends the form during the turn. The reply page is that application's, so
 * the tab stays its own once the turn ends.
 */
async function sentDuringOther(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  const other = await workspace(newJob());
  const sending: { form?: ReturnType<typeof holdOn> } = {};
  const { readers, held, start } = turnsOnTab(page, workspace, folder, {
    harness: () =>
      fakeHarness([], {}, async () => {
        await sending.form?.send(other);
      }),
    line: () => other,
  });
  await readers.readerFor(first, page, AT_WORK);
  await start(other, {
    beforeOpen: () => {
      sending.form = holdOn(page, held, -11);
    },
  });
  assert.deepEqual([sending.form?.answers, tabOwners.ownerOf(page.id)], [[false], other]);
  await leave(page, readers, other);
}

/**
 * A turn that never drives the tab, as a job link's, holds a form the page sends once its tools
 * have the tab. Sent before that turn's harness fails, the form's reply page keeps the tab its own.
 */
async function sentAsLinkFails(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const first = await workspace(newJob());
  const other = await workspace(newJob());
  const sending: { form?: ReturnType<typeof holdOn> } = {};
  const { readers, held, start } = turnsOnTab(page, workspace, folder, {
    harness: () =>
      fakeHarness([], {
        starts: async () => {
          await sending.form?.send(other);
          throw new Error("Codex stopped before the turn");
        },
      }),
    line: () => other,
  });
  await readers.readerFor(first, page, AT_WORK);
  const opened = () => {
    sending.form = holdOn(page, held, -12);
  };
  await assert.rejects(start(other, { drives: false, opened }), STOPPED);
  assert.deepEqual([sending.form?.answers, tabOwners.ownerOf(page.id)], [[false], other]);
  await leave(page, readers, other);
}
