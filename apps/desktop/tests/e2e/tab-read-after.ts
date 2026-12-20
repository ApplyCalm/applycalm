// Send it gives the person the tab of the fill turn of its application, whether the turn's tools
// are up or still to start, and a read the turn let in before then can end after it. The agent
// then hears that the tab is the person's, and reads nothing of what the page shows by then, such
// as the employer's reply to the form (ARCHITECTURE §4.3, Next 335).
import assert from "node:assert/strict";
import { join } from "node:path";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { type BrowserRun, readRefusal } from "@applycalm/harness-bridge/tools/browser";
import { Schema } from "effect";
import type { WebContents } from "electron";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf, type TurnScope } from "../../src/main/job-run.ts";
import {
  type Runs,
  sentByPerson,
  sharedRuns,
  stopDriving,
  watchFill,
} from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "../storage/approved-fill.ts";
import { startupOptions } from "./tab-startup.ts";

type Tools = NonNullable<TurnScope["tools"]>;

const READ = { name: "ac_browser_snapshot", arguments: {} };
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
const refusalOf = ({ reply }: FakeReply) =>
  Schema.decodeUnknownSync(Refused)(reply.result).content[0].text.message;

/** The cases of Send it during a fill turn's start or read, each in its own folder. */
export async function sentDuringFill(page: WebContents, folder: string) {
  await page.loadURL("about:blank");
  await readTakenMidway(page, join(folder, "read"));
  await sentBeforeToolsUp(page, join(folder, "start"));
  await sentWhileHandBackWaits(page, join(folder, "waiting"));
}

/** The runs of the host's tab, each turn of them on `harness`. */
function runsOnTab(page: WebContents, folder: string, harness: ReturnType<typeof fakeHarness>) {
  const options = startupOptions(page, folder, openWorkspace(folder));
  const readers = readerManager(() => page);
  const runs: Runs = sharedRuns(
    { ...options, harness: () => harness, changed: () => undefined },
    readers,
  );
  return { runs, readers };
}

/**
 * Runs a fill turn of a new application on the host's tab, whose harness reads the page `reads`
 * times, with the tools `toolsOf` makes from the turn's own. Gives what each read was refused with.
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
  const harness = fakeHarness(
    Array.from({ length: reads }, () => READ),
    {},
    undefined,
    async (reply) => {
      heard.push(reply);
    },
  );
  const { runs, readers } = runsOnTab(page, folder, harness);
  const { next } = nextTurnsOf(runs, oneAtATime());
  const fill = await fillingTurn(next, application, LINK);
  assert.ok(fill.tools);
  const completed = await next.runTurn({ ...fill, tools: toolsOf(runs, application, fill.tools) });
  assert.equal(completed, true);
  await (await readers.readerFor(application)).close();
  tabOwners.forgetOwner(application);
  return heard.map(refusalOf);
}

/** A blank tab refuses the first read as no page, and the second, ended after Send it, as the person's. */
async function readTakenMidway(page: WebContents, folder: string) {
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
  const refusals = await fillOnTab(
    page,
    folder,
    2,
    (runs, application, tools) => (reach) =>
      tools({
        ...reach,
        browser: async () => sentDuringRead(runs, application, await reach.browser()),
      }),
  );
  assert.deepEqual(refusals, [readRefusal("no_page"), readRefusal("persons_tab")]);
}

/** Send it as the fill starts, before its tools are up, leaves the turn the person's tab. */
async function sentBeforeToolsUp(page: WebContents, folder: string) {
  const refusals = await fillOnTab(page, folder, 1, (runs, application, tools) => (reach) => {
    assert.equal(runs.driven.get(application)?.run, "starting");
    sentByPerson(runs, application);
    return tools(reach);
  });
  assert.deepEqual(refusals, [readRefusal("persons_tab")]);
}

/**
 * Send it while a Hand back waits to start its fill gives the person the tab and holds the fill, so
 * the fill it queued no longer counts as current and never starts.
 */
async function sentWhileHandBackWaits(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const { runs } = runsOnTab(page, folder, fakeHarness([]));
  const driven = watchFill(runs, application);
  assert.equal(driven.run, "waiting");
  const control = runs.control.get(application);
  sentByPerson(runs, application);
  assert.equal(driven.owner.isPersons(), true);
  assert.notEqual(runs.control.get(application), control);
  stopDriving(runs, application, driven);
}
