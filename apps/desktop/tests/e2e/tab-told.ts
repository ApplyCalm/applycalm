// The page is told each time the tab passes between applications, so a held form's Send it can say
// why it waits (Next 340). A page that can't be told must not cost a turn its tab.
import assert from "node:assert/strict";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { jobTurn } from "@applycalm/harness-bridge/tools/job-task";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { serveTools } from "@applycalm/harness-bridge/tools/server";
import { Layer } from "effect";
import type { WebContents } from "electron";
import { jobRuns } from "../../src/main/job-run.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { newJob } from "./tab-held-close.ts";
import { startupOptions } from "./tab-startup.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://orchard.example/jobs/1";

/**
 * A page that can't be told the tab passed to a turn neither stops that turn nor keeps its tools
 * from the tab, and the failure is reported.
 */
export async function failedTabNotice(page: WebContents, folder: string) {
  // Nobody's again, as the case before this one counts its applications from 1 too.
  tabOwners.forget(page.id);
  const workspace = openWorkspace(folder);
  const application = await workspace(newJob());
  const failed = new Error("Cannot notify the page");
  const failures: unknown[] = [];
  const telling = { fails: false };
  const opened: boolean[] = [];
  const jobs = jobRuns({
    ...startupOptions(page, folder, workspace),
    harness: () => fakeHarness([]),
    changed: () => {
      if (telling.fails) throw failed;
    },
    cleanupFailed: (error) => failures.push(error),
  });
  await jobs.turnThenFit({
    application,
    link: LINK,
    turn: jobTurn(LINK, { messages: [], newMessages: [], appLanguage: "en" }),
    tools: async ({ drive, browser }) => {
      drive();
      telling.fails = true;
      await browser().then(
        () => opened.push(true),
        () => opened.push(false),
      );
      telling.fails = false;
      return serveTools(Layer.empty);
    },
  });
  assert.deepEqual([opened, failures], [[true], [failed]]);
}
