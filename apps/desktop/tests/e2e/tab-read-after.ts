// Send it gives the person the tab of the fill turn of its application, whether the turn's tools
// are up, still to start or the fill only asked for, and a read the turn let in before then can end
// after it. The agent then hears that the tab is the person's, or never has the task, and reads
// nothing of what the page shows by then, such as the employer's reply (ARCHITECTURE §4.3, Next 335).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { join } from "node:path";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { runsOf } from "@applycalm/core/runs";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { type BrowserRun, readRefusal } from "@applycalm/harness-bridge/tools/browser";
import { Schema } from "effect";
import type { WebContents } from "electron";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf, type TurnScope } from "../../src/main/job-run.ts";
import {
  givePersonTab,
  type Runs,
  sentByPerson,
  sharedRuns,
  watchHandBack,
} from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { startupOptions } from "./tab-startup.ts";

type Tools = NonNullable<TurnScope["tools"]>;
type Harness = ReturnType<typeof fakeHarness>;

const READ = { name: "ac_browser_snapshot", arguments: {} };
const REPLY = "Thank you for applying";
const Read = Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) });
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
/** The tree a read gave, or the words it was refused with. */
const outcomeOf = ({ reply }: FakeReply): string =>
  Schema.is(Read)(reply.result)
    ? reply.result.structuredContent.tree
    : Schema.decodeUnknownSync(Refused)(reply.result).content[0].text.message;

/**
 * The cases of Send it during a fill turn's start or read, each in its own folder. `local` holds
 * the sites on this computer the host's agent may read.
 */
export async function sentDuringFill(page: WebContents, folder: string, local: readonly string[]) {
  await readTakenMidway(page, join(folder, "read"), local);
  await page.loadURL("about:blank");
  await sentBeforeToolsUp(page, join(folder, "start"));
  await sentWhileHandBackWaits(page, join(folder, "waiting"));
  await sentBeforeWatch(page, join(folder, "asked"));
}

/** The runs of the host's tab, each turn of them on the harness `harness` gives. */
function runsOnTab(page: WebContents, folder: string, harness: () => Harness) {
  const options = startupOptions(page, folder, openWorkspace(folder));
  const readers = readerManager(() => page);
  const runs: Runs = sharedRuns({ ...options, harness, changed: () => undefined }, readers);
  return { runs, readers };
}

/**
 * Runs a fill turn of a new application on the host's tab, whose harness reads the page `reads`
 * times, with the tools `toolsOf` makes from the turn's own. Gives what each read gave, how many
 * times the harness started, who has the application's tab by its control once the turn is over,
 * and how the turn's run ended.
 */
async function fillOnTab(
  page: WebContents,
  folder: string,
  reads: number,
  toolsOf: (runs: Runs, application: number, tools: Tools) => Tools,
) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const heard: FakeReply[] = [];
  let started = 0;
  const harness = fakeHarness(
    Array.from({ length: reads }, () => READ),
    {},
    undefined,
    async (reply) => {
      heard.push(reply);
    },
  );
  const { runs, readers } = runsOnTab(page, folder, () => {
    started += 1;
    return harness;
  });
  const { next } = nextTurnsOf(runs, oneAtATime());
  const fill = await fillingTurn(next, application, LINK);
  assert.ok(fill.tools);
  await next.runTurn({ ...fill, tools: toolsOf(runs, application, fill.tools) });
  await (await readers.readerFor(application)).close();
  tabOwners.forgetOwner(application);
  const run = (await workspace(runsOf(application))).at(-1);
  const end = run?.events.find((event) => event.kind === "ended")?.reason;
  const control = runs.control.get(application)?.owner;
  return { outcomes: heard.map(outcomeOf), started, control, end };
}

/** Serves the employer's reply to the form on this computer, as the host's agent may read it. */
async function replyPage(local: readonly string[]) {
  const server = createServer((_request, answer) => {
    answer.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    answer.end(`<!doctype html><title>Applied</title><main><h1>${REPLY}</h1></main>`);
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
    const sentDuringRead = (runs: Runs, application: number, base: BrowserRun): BrowserRun => ({
      ...base,
      snapshot: () => {
        reads += 1;
        if (reads === 2) sentByPerson(runs, application);
        return base.snapshot();
      },
    });
    const { outcomes } = await fillOnTab(
      page,
      folder,
      2,
      (runs, application, tools) => (reach) =>
        tools({
          ...reach,
          browser: async () => sentDuringRead(runs, application, await reach.browser()),
        }),
    );
    const [first, second] = outcomes;
    assert.equal(outcomes.length, 2);
    assert.match(first ?? "", new RegExp(REPLY));
    assert.equal(second, readRefusal("persons_tab"));
  } finally {
    await reply.close();
  }
}

/**
 * Send it as the fill starts, before its tools are up, ends the fill as Take control does, before
 * its harness has the task, so the person hands back.
 */
async function sentBeforeToolsUp(page: WebContents, folder: string) {
  const ran = await fillOnTab(page, folder, 1, (runs, application, tools) => {
    return (reach) => {
      assert.equal(runs.driven.get(application)?.run, "starting");
      sentByPerson(runs, application);
      return tools(reach);
    };
  });
  assert.deepEqual(ran, { outcomes: [], started: 0, control: "person", end: "tookControl" });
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
    const ready = Promise.withResolvers<{ link: string; current: () => boolean }>();
    const current = stillCurrent(application);
    const waiting = watchHandBack(runs, application, () => ready.promise, unlessAtWork);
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

/**
 * Send it after a fill was asked for, while that fill waits to take the tab, leaves the tab the
 * person's, so that fill starts no harness. A fill asked for after the press starts.
 */
async function sentBeforeWatch(page: WebContents, folder: string) {
  const application = await approvedFill(openWorkspace(folder), folder, [ORCHARD]);
  let started = 0;
  const { runs, readers } = runsOnTab(page, folder, () => {
    started += 1;
    return fakeHarness([]);
  });
  // The form the tab holds on the application's line while no turn works.
  givePersonTab(runs, application);
  const { unlessAtWork, stillCurrent } = nextTurnsOf(runs, oneAtATime());
  const asked = unlessAtWork(stillCurrent(application));
  const before = await fillingTurn(asked, application, LINK);
  sentByPerson(runs, application);
  assert.equal(await asked.runTurn(before), false);
  assert.equal(started, 0, "a fill asked for before Send it");
  const later = unlessAtWork(stillCurrent(application));
  await later.runTurn(await fillingTurn(later, application, LINK));
  await (await readers.readerFor(application)).close();
  tabOwners.forgetOwner(application);
  assert.equal(started, 1, "a fill asked for after Send it");
}
