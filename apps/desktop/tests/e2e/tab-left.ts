// An application that leaves work is no longer the tab's last user, so a form the page sends later
// shows on no line and a download there goes to no application (council on PR 357).
import assert from "node:assert/strict";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import type { WebContents } from "electron";
import { jobRuns } from "../../src/main/job-run.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { newJob } from "./tab-held-close.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";

/** A turn's tools open the tab, then the person moves its application out of work. */
export async function leftWork(page: WebContents, folder: string) {
  const workspace = openWorkspace(folder);
  const application = await workspace(newJob());
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    harness: () => fakeHarness([]),
    changed: () => undefined,
  });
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
  const users = () => [jobs.tabUser(page.id), jobs.heldFor(page.id), tabOwners.ownerOf(page.id)];
  assert.deepEqual(users(), [application, application, application]);
  const move = () => workspace(moveApplication(application, "archived"));
  assert.equal(await jobs.leaveWork(application, move, () => true), true);
  assert.deepEqual(users(), [undefined, undefined, undefined]);
}
