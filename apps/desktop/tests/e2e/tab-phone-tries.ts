// A phone's Try again on one application while another's turn has the tab (ARCHITECTURE §8). The
// turn at work makes way, and the new one starts only if the person has no part in the tab by then:
// neither handed to them after the last look at the runs, nor taken by them as that turn stopped.
import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { startFromWords } from "@applycalm/core/messages";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import { BrowserWindow, type WebContents } from "electron";
import { type JobRuns, jobRuns, type TurnTools } from "../../src/main/job-run.ts";
import { phoneTries } from "../../src/main/phone-retry.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { viewOf } from "../storage/phone-view.ts";
import { newJob } from "./tab-held-close.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";
const TURN = jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" });
const SIGN_IN = { reason: "login_required", message: "Sign in, then press Hand back." };
const HANDOFF = { name: "ac_handoff", arguments: SIGN_IN };

/** The tools of a turn that drives the tab, as a fill's. */
const drives = async ({ drive, browser }: TurnTools) => {
  drive();
  await browser();
  return serveTools(Layer.empty);
};

async function pressesKey(page: WebContents) {
  const heard = once(page, "before-input-event");
  page.sendInputEvent({ type: "keyDown", keyCode: "a" });
  await heard;
  page.sendInputEvent({ type: "keyUp", keyCode: "a" });
}

// Take control is over once the turn has stopped, so no press waits for it here.
async function pressesTakeControl(_: WebContents, jobs: JobRuns) {
  const active = jobs.browserActivity();
  assert.ok(typeof active === "object", "the turn that stops still offers Take control");
  void jobs.takeControl(active);
}

async function movesTheBar({ id: tab }: WebContents, jobs: JobRuns) {
  void jobs.takeControl({ tab });
}

const OTHERS: Readonly<Record<string, Other>> = {
  left: { as: async () => undefined },
  key: { as: pressesKey },
  button: { as: pressesTakeControl },
  bar: { as: movesTheBar },
  signIn: { handsOver: true },
};

/** Runs each case in a hidden tab, in a folder of its own, and writes what came of it. */
export async function phoneTriesOfTab({ result }: { readonly result: string }): Promise<void> {
  const window = new BrowserWindow({ show: false });
  // A window with no page hears no key.
  await window.loadURL("about:blank");
  const saw: Record<string, unknown> = {};
  for (const [name, other] of Object.entries(OTHERS))
    saw[name] = await triedBeside(window.webContents, join(dirname(result), name), other);
  writeFileSync(result, JSON.stringify(saw));
  window.destroy();
}

/** The turn at work: one that drives the tab, with what the person does `as` it stops, or a job link's. */
type Other =
  | { readonly as: (page: WebContents, jobs: JobRuns) => Promise<void> }
  | { readonly handsOver: true };

/** Whether the person took the tab, and how many turns a phone's Try again on another job started. */
async function triedBeside(page: WebContents, folder: string, other: Other) {
  const workspace = openWorkspace(folder);
  const application = await workspace(newJob());
  const tried = await workspace(startFromWords("Orchard Lane, support engineer"));
  const [atWork, looked, handed] = [0, 1, 2].map(() => Promise.withResolvers<void>());
  assert.ok(atWork && looked && handed);
  const hands = "handsOver" in other;
  const working = fakeHarness(
    hands ? [HANDOFF] : [],
    {
      waits: true,
      starts: async () => {
        atWork.resolve();
        if (hands) await looked.promise;
      },
      halted: async () => (hands ? undefined : other.as(page, jobs)),
    },
    undefined,
    async () => handed.resolve(),
  );
  const harnesses = [working, fakeHarness([])];
  const jobs: JobRuns = jobRuns({
    ...startupOptions(page, folder, workspace),
    harness: () => harnesses.shift() ?? assert.fail("No third turn starts"),
    changed: () => undefined,
  });
  const scope = { application, link: LINK, turn: TURN };
  const works = jobs.turnThenFit(hands ? scope : { ...scope, tools: drives });
  await atWork.promise;
  assert.equal(jobs.tabUser(), application);
  const asked = Object.assign(() => true, { unsent: () => true, allowed: () => true });
  const view = await viewOf(workspace, tried, { turnDue: true });
  const services = {
    workspace,
    held: { any: () => false, formsOf: () => new Set<string>() },
    runs: jobs,
  };
  const { ...tries } = await phoneTries(services, view, asked);
  const stands = async () => {
    const stood = (await tries.stands?.()) === true;
    looked.resolve();
    if (hands) await handed.promise;
    return stood;
  };
  const current = Object.assign(() => true, tries, { stands });
  await jobs.goOn(tried, null, { recipient: { searchModel: null } }, current);
  await works;
  const took = jobs.personHasTab(application);
  tabOwners.forgetOwner(application);
  const started = (await workspace(runsOf(tried))).length;
  return { took, started };
}
