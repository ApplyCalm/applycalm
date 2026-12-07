import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { installedCodex } from "../../../scripts/codex/recording.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-recording-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** An environment whose `codex` is a made-up program that runs `script`. */
function codexThatRuns(name: string, script: string) {
  const folder = join(root, name);
  mkdirSync(folder);
  writeFileSync(join(folder, "codex"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(folder, "codex"), 0o755);
  return { PATH: `${folder}:/usr/bin:/bin` };
}

void test("a Codex whose --version runs is installed, and its line comes back", () => {
  assert.equal(installedCodex(codexThatRuns("named", "echo 'codex-cli 1.2.3'")), "codex-cli 1.2.3");
});

// ApplyCalm pins no Codex version, so a Codex that runs and prints none is still installed.
void test("a Codex whose --version runs and prints nothing is installed", () => {
  assert.equal(installedCodex(codexThatRuns("quiet", "exit 0")), "");
});

void test("a Codex whose --version fails is not installed", () => {
  assert.throws(() => installedCodex(codexThatRuns("broken", "exit 3")), /exit 3/);
});
