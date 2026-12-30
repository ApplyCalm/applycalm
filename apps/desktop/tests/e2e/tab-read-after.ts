// Send it gives the person the tab of the fill turn of its application, whether the turn's harness
// works or is still to start, and a read the turn let in before then can end after it. The agent
// then hears that the tab is the person's, or never has the task, and reads nothing of what the
// page shows by then, such as the employer's reply (ARCHITECTURE §4.3, Next 335).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { join } from "node:path";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { runsOf } from "@applycalm/core/runs";
import { handedTo, pageEmptied } from "@applycalm/browser-engine/page-owners";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { moveRefusal, readRefusal } from "@applycalm/harness-bridge/tools/browser";
import { Schema } from "effect";
import type { WebContents } from "electron";
import type { TabRun } from "../../src/main/job-browser.ts";
import type { Current } from "../../src/main/job-run.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { type ReaderManager, readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf, type TurnScope } from "../../src/main/job-run.ts";
import { watchHandBack } from "../../src/main/hand-back.ts";
import { type Runs, sentByPerson, sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { startupOptions } from "./tab-startup.ts";

type Tools = NonNullable<TurnScope["tools"]>;
type Harness = ReturnType<typeof fakeHarness>;

export const READ = { name: "ac_browser_snapshot", arguments: {} };
export const MOVE = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
export const REPLY = "Thank you for applying";
const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
const Moved = Schema.Struct({ structuredContent: Schema.Struct({ title: Schema.String }) });
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
/** The tree a read gave, the title of the page a move opened, or the words either was refused with. */
export function outcomeOf({ reply }: FakeReply): string {
  if (Schema.is(Read)(reply.result)) return reply.result.structuredContent.tree;
  if (Schema.is(Moved)(reply.result)) return reply.result.structuredContent.title;
  return Schema.decodeUnknownSync(Refused)(reply.result).content[0].text.message;
}

/**
 * The cases of Send it during a fill turn's start or read, each in its own folder. `local` holds
 * the sites on this computer the host's agent may read.
 */
export async function sentDuringFill(page: WebContents, folder: string, local: readonly string[]) {
  await readTakenMidway(page, join(folder, "read"), local);
  await movedAfterSend(page, join(folder, "move"), local);
  await page.loadURL("about:blank");
  await sentBeforeHarness(page, join(folder, "start"));
  await sentWhileHandBackWaits(page, join(folder, "waiting"));
  await givenBackAgainInLine(page, join(folder, "line"));
}

/** The runs of the host's tab, each turn of them on the harness `harness` gives. */
export function runsOnTab(
  page: WebContents,
  folder: string,
  harness: () => Harness,
  wrap?: (reader: PageReader) => PageReader,
) {
  const options = startupOptions(page, folder, openWorkspace(folder));
  const manager = readerManager(() => undefined);
  const readers =
    wrap === undefined
      ? manager
      : {
          ...manager,
          readerFor: async (...turn: Parameters<ReaderManager["readerFor"]>) =>
            wrap(await manager.readerFor(...turn)),
        };
  const runs: Runs = sharedRuns({ ...options, harness, changed: () => undefined }, readers);
  return { runs, readers };
}

/** What a fill turn's harness calls, in order, and the job link the turn opens. */
interface FillCalls {
  readonly calls: readonly { readonly name: string; readonly arguments: object }[];
  readonly link: string;
}

/**
 * Runs a fill turn of a new application on the host's tab, whose harness makes the calls `turn`
 * gives, with the tools `toolsOf` makes from the turn's own. Gives what each read gave, how many
 * times the harness started, who has the application's tab by its control once the turn is over,
 * and how the turn's run ended.
 */
async function fillOnTab(
  page: WebContents,
  folder: string,
  turn: FillCalls,
  toolsOf: (runs: Runs, application: number, tools: Tools) => Tools,
) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  // The host opened the page here for this application, as its agent does. An earlier case's Hand
  // back can have made the tab another application's.
  pageEmptied(page);
  handedTo(page, application);
  const heard: FakeReply[] = [];
  let started = 0;
  const harness = fakeHarness([...turn.calls], {}, undefined, async (reply) => {
    heard.push(reply);
  });
  const { runs, readers } = runsOnTab(page, folder, () => {
    started += 1;
    return harness;
  });
  const { next } = nextTurnsOf(runs, oneAtATime());
  const fill = await fillingTurn(next, application, turn.link);
  assert.ok(fill.tools);
  await next.runTurn({ ...fill, tools: toolsOf(runs, application, fill.tools) });
  await (await readers.readerFor(application, page, AbortSignal.abort())).close();
  tabOwners.forgetOwner(application);
  const run = (await workspace(runsOf(application))).at(-1);
  const end = run?.events.find((event) => event.kind === "ended")?.reason;
  const control = runs.control.get(application)?.owner;
  return { outcomes: heard.map(outcomeOf), started, control, end };
}

/** Serves the employer's reply to the form on this computer, as the host's agent may read it. */
export async function replyPage(
  local: readonly string[],
  page = `<!doctype html><title>Applied</title><main><h1>${REPLY}</h1></main>`,
) {
  const server = createServer((_request, answer) => {
    answer.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    answer.end(page);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(typeof address === "object" && address !== null);
  const origin = `http://127.0.0.1:${String(address.port)}`;
  allowLocalSites([...local, origin]);
  const close = async () => {
    allowLocalSites(local);
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  };
  return { address: `${origin}/`, close };
}

/** The first read gives the reply, and the second, ended after Send it, is refused as the person's. */
async function readTakenMidway(page: WebContents, folder: string, local: readonly string[]) {
  const reply = await replyPage(local);
  try {
    await page.loadURL(reply.address);
    let reads = 0;
    // Send it lands once the turn let its second read in, before that read ends.
    const sentDuringRead = (runs: Runs, application: number, base: TabRun): TabRun => ({
      ...base,
      snapshot: () => {
        reads += 1;
        if (reads === 2) sentByPerson(runs, application);
        return base.snapshot();
      },
    });
    const twice = { calls: [READ, READ], link: LINK };
    const ran = await fillOnTab(page, folder, twice, wrapped(sentDuringRead));
    const { outcomes, started, end } = ran;
    const [first, second] = outcomes;
    assert.equal(outcomes.length, 2);
    // The turn goes on to its end with the tab the person's, as Send it stops no harness at work.
    assert.equal(started, 1);
    assert.equal(end, undefined);
    assert.match(first ?? "", new RegExp(REPLY));
    assert.equal(second, readRefusal("persons_tab"));
  } finally {
    await reply.close();
  }
}

/**
 * A move whose page loads as Send it gives the person the tab is refused as the person's, so the
 * agent hears nothing of the page it opened, such as the employer's reply as its title.
 */
async function movedAfterSend(page: WebContents, folder: string, local: readonly string[]) {
  const reply = await replyPage(local);
  try {
    await page.loadURL("about:blank");
    const opening = { calls: [MOVE], link: reply.address };
    const ran = await fillOnTab(page, folder, opening, wrapped(sentDuringMove));
    assert.deepEqual(ran.outcomes, [moveRefusal("persons_tab")]);
    assert.equal(ran.started, 1);
    assert.equal(ran.end, undefined);
  } finally {
    await reply.close();
  }
}

/** The tab of a fill turn, on which Send it lands once a move's page loaded. */
const sentDuringMove = (runs: Runs, application: number, base: TabRun): TabRun => ({
  ...base,
  navigate: async (target) => {
    const moved = await base.navigate(target);
    // Only a page that opened shows the reply, so a load that failed lands no Send it and fails.
    if ("opened" in moved) sentByPerson(runs, application);
    return moved;
  },
});

/** The tools of a fill turn, whose tab `wrap` makes from the turn's own. */
function wrapped(wrap: (runs: Runs, application: number, base: TabRun) => TabRun) {
  return (runs: Runs, application: number, tools: Tools): Tools =>
    (reach) =>
      tools({ ...reach, browser: async () => wrap(runs, application, await reach.browser()) });
}

/**
 * Send it as the fill starts, before its tools are up or once they are but before its harness,
 * ends the fill as Take control does, before the harness has the task, so the person hands back.
 */
async function sentBeforeHarness(page: WebContents, folder: string) {
  for (const toolsUp of [false, true]) {
    const at = join(folder, toolsUp ? "tools" : "starting");
    const once = { calls: [READ], link: LINK };
    const ran = await fillOnTab(page, at, once, (runs, application, tools) => async (reach) => {
      if (!toolsUp) sentByPerson(runs, application);
      const served = await tools(reach);
      assert.equal(typeof runs.driven.get(application)?.run, "number");
      if (toolsUp) sentByPerson(runs, application);
      return served;
    });
    const taken = { outcomes: [], started: 0, control: "person", end: "tookControl" };
    assert.deepEqual(ran, taken, toolsUp ? "with the tools up" : "as the fill starts");
  }
}

/**
 * Send it while a Hand back waits to start its fill, after an earlier Take control or none, gives
 * the person the tab and starts no fill, so the person hands back again.
 */
async function sentWhileHandBackWaits(page: WebContents, folder: string) {
  for (const took of [false, true]) {
    const at = join(folder, took ? "took" : "fresh");
    const application = await approvedFill(openWorkspace(at), at, [ORCHARD]);
    let started = 0;
    const { runs } = runsOnTab(page, at, () => {
      started += 1;
      return fakeHarness([]);
    });
    // Take control leaves this control behind until a fill starts.
    if (took) runs.control.set(application, { owner: "person" });
    const { unlessAtWork, stillCurrent } = nextTurnsOf(runs, oneAtATime());
    const ready = Promise.withResolvers<{ link: string; current: Current }>();
    const current = stillCurrent(application);
    const waiting = watchHandBack(runs, application, () => ready.promise, { unlessAtWork });
    const driven = runs.driven.get(application);
    assert.ok(driven?.run === "waiting");
    sentByPerson(runs, application);
    assert.equal(driven.owner.isPersons(), true);
    ready.resolve({ link: LINK, current });
    await waiting;
    // A fill the Hand back queued would keep its watch on the tab until it ends.
    assert.equal(runs.driven.has(application), false, took ? "after Take control" : "fresh");
    assert.equal(started, 0);
  }
}

/** A page given back again and again while its turn waits in the line is listened to once. */
async function givenBackAgainInLine(page: WebContents, folder: string) {
  const application = await approvedFill(openWorkspace(folder), folder, [ORCHARD]);
  const { runs } = runsOnTab(page, folder, () => fakeHarness([]));
  const kept = {
    room: () => true,
    waiting: () => 1,
    holders: () => [application],
    given: () => page,
    turnsTabs: () => [],
    turnIn: () => undefined,
    turnOver: () => undefined,
    shown: () => undefined,
  };
  const inLine: Runs = { ...runs, options: { ...runs.options, kept } };
  const line = {
    full: () => true,
    up: async () => undefined,
    unusedSince: () => () => true,
    holds: () => () => undefined,
    waits: () => true,
  };
  const { unlessAtWork } = nextTurnsOf(inLine, oneAtATime());
  // The Hand back before, whose turn started at once, listens until the page moves on.
  await page.loadURL("about:blank");
  const before = page.listenerCount("did-navigate");
  const added = () => page.listenerCount("did-navigate") - before;
  const givesBack = () =>
    watchHandBack(inLine, application, async () => undefined, {
      unlessAtWork,
      line,
      start: async () => undefined,
    });
  for (let time = 0; time < 3; time += 1) await givesBack();
  assert.equal(added(), 1);
  await page.loadURL("about:blank");
  assert.equal(added(), 0);
  // The next page is given back anew.
  await givesBack();
  assert.equal(added(), 1);
  await page.loadURL("about:blank");
}
