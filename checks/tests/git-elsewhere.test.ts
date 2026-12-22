// A hook runs with GIT_DIR and GIT_INDEX_FILE set, and git obeys them over `-C`. On 2026-12-22 the
// tests of red-check, run by the commit hook, committed their planted files to this repository.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gitIn, withoutRepository } from "../lib.ts";

const bystander = mkdtempSync(join(tmpdir(), "bystander-"));
after(() => {
  rmSync(bystander, { recursive: true, force: true });
});

/** Every file of the bystander's `.git`, its config, HEAD, refs, index and objects, as text. */
function state(): Map<string, string> {
  const folder = join(bystander, ".git");
  const names = readdirSync(folder, { recursive: true, encoding: "utf8" }).toSorted();
  return new Map(
    names
      .filter((name) => statSync(join(folder, name)).isFile())
      .map((name) => [name, readFileSync(join(folder, name), "base64")]),
  );
}

// The run inside is a whole test file, which passes Bun's 5 seconds on a busy machine.
const LIMIT = { timeout: 120_000 };

void test("red-check and its tests leave the repository a hook names as it was", LIMIT, () => {
  gitIn(bystander, ["init", "--quiet"]);
  const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
  gitIn(bystander, [...who, "commit", "--quiet", "--allow-empty", "-m", "Planted"]);
  gitIn(bystander, ["read-tree", "HEAD"]);
  const before = state();
  const run = spawnSync("bun", ["test", join(import.meta.dirname, "red-check.test.ts")], {
    encoding: "utf8",
    env: {
      // Nothing of the hook this test may run in, which names the real repository.
      ...withoutRepository(),
      GIT_DIR: join(bystander, ".git"),
      GIT_INDEX_FILE: join(bystander, ".git", "index"),
    },
  });
  assert.deepEqual([...state().keys()], [...before.keys()], "a file came or went");
  assert.deepEqual(state(), before);
  assert.equal(run.status, 0, run.stderr);
});
