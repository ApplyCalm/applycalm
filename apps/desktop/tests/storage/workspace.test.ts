// The workspace holds the person's profile, CVs, applications and downloads, so only they may open
// it, as the error log's folder (Next 66). The folder's mode guards the files in it.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { listEntries } from "@applycalm/core/profile";
import { openWorkspace } from "../../src/main/workspace.ts";

// Each test's folder, in the build output that git ignores (AGENTS.md, rule 1).
const runs = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "storage-tests");
mkdirSync(runs, { recursive: true });
const modeOf = (path: string) => statSync(path).mode & 0o777;

void test("a new workspace folder is the person's alone, and its database opens in it", async () => {
  const folder = join(mkdtempSync(join(runs, "workspace-")), "workspace");
  const workspace = openWorkspace(folder);
  assert.deepEqual(await workspace(listEntries), []);
  assert.equal(modeOf(folder), 0o700);
});

void test("a workspace folder that others could open is made the person's alone", () => {
  const folder = mkdtempSync(join(runs, "workspace-"));
  chmodSync(folder, 0o755);
  openWorkspace(folder);
  assert.equal(modeOf(folder), 0o700);
});
