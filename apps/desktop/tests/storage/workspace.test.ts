// The workspace holds the person's profile, CVs, applications and downloads, so only they may open
// it, as the error log's folder (Next 66). The folder's mode guards the files in it.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listEntries } from "@applycalm/core/profile";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const runs = testFolder("workspace");
const modeOf = (path: string) => statSync(path).mode & 0o777;

void test("a new workspace folder is the person's alone, and its database opens in it", async () => {
  const folder = join(mkdtempSync(join(runs, "workspace-")), "workspace");
  // Under a umask that lets others read, as many Linux systems set it.
  const umask = process.umask(0o022);
  try {
    const workspace = openWorkspace(folder);
    assert.deepEqual(await workspace(listEntries), []);
  } finally {
    process.umask(umask);
  }
  assert.ok(existsSync(join(folder, DATABASE_FILE)), "the database is not in the workspace");
  assert.equal(modeOf(folder), keptMode(0o700));
});

void test("a workspace folder that others could open is made the person's alone", async () => {
  const folder = mkdtempSync(join(runs, "workspace-"));
  chmodSync(folder, 0o755);
  const workspace = openWorkspace(folder);
  assert.deepEqual(await workspace(listEntries), []);
  assert.equal(modeOf(folder), keptMode(0o700));
});
