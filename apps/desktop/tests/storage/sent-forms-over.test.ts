// The thanks of a form that come as the app quits, or once its application is deleted (PRD,
// Journey B step 9; ARCHITECTURE §9).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { deletedIn, deleteApplication } from "@applycalm/core/delete";
import { sentForms } from "../../src/main/sent-forms.ts";
import { allOver } from "../../src/main/under-way.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const FORM = "https://apply.orchard-lane.example/jobs/4567890/apply";
const END = {
  outcome: "applied",
  site: "apply.orchard-lane.example",
  from: [FORM],
  shownAt: [FORM],
  held: [],
} as const;
const folders = testFolder("sent-forms-over");

/** An application whose person sent its form, and what a quit waits for beside its turns. */
async function sent() {
  const folder = mkdtempSync(join(folders, "over-"));
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [FORM]);
  const underWay = new Set<Promise<unknown>>();
  const failed: unknown[] = [];
  const watch = sentForms({
    workspace,
    settings: () => ({ language: "en", appearance: "system" }),
    runs: () => ({
      tabUser: () => application,
      leaveWork: async (_id, move) => {
        await move();
        return true;
      },
      moves: new Map(),
    }),
    changed: () => undefined,
    failed: (error) => failed.push(error),
    underWay,
  });
  const tell = watch.begins(1)?.tell;
  assert.ok(tell);
  return { folder, workspace, application, underWay, failed, tell };
}

void test("the thanks for a form of a deleted application are no failure to tell of", async () => {
  const { folder, workspace, application, underWay, failed, tell } = await sent();
  const aside = deletedIn(join(folder, "downloading"), application);
  await workspace(deleteApplication(folder, application, aside));
  await Promise.all([tell(END), allOver(underWay)]);
  assert.deepEqual(failed, []);
});
