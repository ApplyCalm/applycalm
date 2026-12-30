// Whose tab it is through real turns on the host's tab, so a box a page opens is the agent's only
// while the agent has that tab (ARCHITECTURE §4.3).
import assert from "node:assert/strict";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import type { WebContents } from "electron";
import { readerManager } from "../../src/main/job-readers.ts";
import { nextTurnsOf, type TurnTools } from "../../src/main/job-run.ts";
import { givePersonTab, type Runs, sharedRuns } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { agentHas } from "../../src/main/tab-driver.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { newJob } from "./tab-held-close.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";

/**
 * A turn on a job link has the tab from its task to its end. A turn with no tool on the tab, as
 * tailoring and the fit check are, never has it, nor has a turn whose tab the person took.
 */
export async function agentHasTab(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const application = await workspace(newJob());
  const seen: boolean[] = [];
  const note = () => seen.push(agentHas(page.id));
  let atTask: () => void = note;
  const readers = readerManager(() => undefined);
  const runs: Runs = sharedRuns(
    {
      ...startupOptions(page, folder, workspace),
      harness: () => fakeHarness([], {}, async () => atTask()),
      changed: (id) => assert.equal(id, application),
    },
    readers,
  );
  const { next } = nextTurnsOf(runs, oneAtATime());
  const turn = jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" });
  const seenIn = async (tools?: (made: TurnTools) => ReturnType<typeof serveTools>) => {
    seen.length = 0;
    note();
    await next.runTurn({ application, link: LINK, turn, ...(tools ? { tools } : {}) });
    note();
    return [...seen];
  };
  try {
    assert.deepEqual(await seenIn(), [false, true, false], "a turn on a job link");
    assert.equal(tabOwners.ownerOf(page.id), application);
    const none = await seenIn(() => serveTools(Layer.empty));
    assert.deepEqual(none, [false, false, false], "a turn with no tool on the tab");
    atTask = () => {
      note();
      givePersonTab(runs, application);
      note();
    };
    const taken = await seenIn(async ({ drive, browser }) => {
      drive();
      await browser();
      return serveTools(Layer.empty);
    });
    assert.deepEqual(taken, [false, true, false, false], "a fill whose tab became the person's");
  } finally {
    await (await readers.readerFor(application, page, AbortSignal.abort())).close();
    tabOwners.forget(page.id);
  }
}
