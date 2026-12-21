// An application that leaves work is no longer the tab's last user, so a form the page sends later
// shows on no line and a download there goes to no application (council on PR 357).
import assert from "node:assert/strict";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import type { WebContents } from "electron";
import { placeDownloads } from "../../src/main/downloads.ts";
import { heldLines } from "../../src/main/held-lines.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { newJob } from "./tab-held-close.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";
const changed = () => undefined;
const stop = () => assert.fail("A download no application placed has nothing to stop");

/** A turn's tools open the tab, then the person moves its application out of work. */
export async function leftWork(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const application = await workspace(newJob());
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    harness: () => fakeHarness([]),
    changed,
  });
  // The held lines and the downloads read the runs as main.ts has them read.
  const held = heldLines({
    workspace,
    lineFor: jobs.heldFor,
    userOf: jobs.tabUser,
    toPerson: () => undefined,
    sends: () => undefined,
    changed,
    failed: (error) => assert.ifError(error),
  });
  const downloads = placeDownloads({ workspace, folder, tabUser: jobs.tabUser, changed });
  await jobs.turnThenFit({
    application,
    link: LINK,
    turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
    tools: async ({ drive, browser }) => {
      drive();
      await browser();
      return serveTools(Layer.empty);
    },
  });
  assert.deepEqual([jobs.tabUser(page.id), held.watch.takes(page.id)], [application, true]);
  const move = () => workspace(moveApplication(application, "archived"));
  assert.equal(await jobs.leaveWork(application, move, () => true), true);
  // No line takes a form the page sends now, so the guard cancels it, and a download is not kept.
  const download = { name: "offer.pdf", tabId: page.id, total: 10, stop };
  assert.deepEqual([held.watch.takes(page.id), downloads(download)], [false, undefined]);
}
