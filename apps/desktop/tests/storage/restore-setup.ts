// A workspace with an export of it, for the tests of workspace-restore.ts (PRD §5).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  addApplication,
  applicationFolder,
  listApplications,
  recordJob,
} from "@applycalm/core/applications";
import { backupDatabase, DATABASE_FILE } from "@applycalm/core/storage";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

export const root = testFolder("workspace-restore");
export const TIME = "20261222-101530";
export const AT = "2026-12-22T10:00:00.000Z";
// Made-up data only (AGENTS.md, rule 8).
export const posting = (name: string) => ({
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: `https://jobs.example.com/${name}`,
  status: "in_progress" as const,
});
const JOB = {
  company: "Orchard Lane",
  role: "Support Engineer",
  description: "A posting.",
  language: "en",
};

export const links = async (workspace: Workspace) =>
  (await workspace(listApplications)).map((each) => each.sourceUrl);

export const exportOf = (
  workspace: Workspace,
  folder: string,
  place = mkdtempSync(join(root, "place-")),
) => exportWorkspace(folder, place, { backupDb: (target) => workspace(backupDatabase(target)) });

/** A data folder whose workspace has one job, an export of it, and a job added since. */
export async function exported() {
  const data = mkdtempSync(join(root, "data-"));
  const folder = join(data, "workspace");
  const workspace = openWorkspace(folder);
  const first = await workspace(addApplication(posting("first")));
  await workspace(recordJob(folder, first, JOB));
  const dir = await workspace(applicationFolder(first));
  assert.ok(dir !== null);
  const copy = await exportOf(workspace, folder);
  await workspace(addApplication(posting("since")));
  return { data, folder, workspace, copy, dir };
}

export const inDatabase = (folder: string, change: string) => {
  const database = new DatabaseSync(join(folder, DATABASE_FILE));
  database.exec(change);
  database.close();
};

/** Runs `body` with a file call of Node's own changed by `change`, which gives the way back. */
export async function patched(change: () => () => void, body: () => Promise<void>) {
  const undo = change();
  syncBuiltinESMExports();
  try {
    await body();
  } finally {
    undo();
    syncBuiltinESMExports();
  }
}
