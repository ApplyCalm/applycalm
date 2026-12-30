import assert from "node:assert/strict";
import { test } from "node:test";
import { findHookFaults, findLanguageFaults } from "../one-language.ts";

void test("TypeScript, config and Markdown files pass", () => {
  const files = ["checks/main.ts", "package.json", "README.md", "apps/desktop/src/App.tsx"];
  assert.deepEqual(findLanguageFaults(files, []), []);
});

for (const file of [
  "scripts/build.js",
  "tools/report.py",
  "release.sh",
  "vite.config.mjs",
  "View.jsx",
]) {
  void test(`${file} is a fault`, () => {
    assert.deepEqual(
      findLanguageFaults([file], []).map((finding) => finding.file),
      [file],
    );
  });
}

void test("a file on the skip list passes", () => {
  assert.deepEqual(findLanguageFaults(["vendor/acp/index.js"], ["vendor/"]), []);
});

const SCRIPTS = new Map([
  ["check", "bun checks/run-parallel.ts check"],
  ["words", "echo words"],
  ["words.ts", "echo words"],
]);
const hookFaults = (text: string) =>
  findHookFaults(".githooks/pre-commit", `#!/bin/sh\n${text}\n`, SCRIPTS).map((one) => one.message);

void test("a hook with one line that calls a TypeScript file passes", () => {
  assert.deepEqual(hookFaults("exec bun run check"), []);
  assert.deepEqual(hookFaults('exec bun checks/run-commit.ts --message "$1"'), []);
});

void test("a hook with logic of its own is a fault", () => {
  assert.deepEqual(hookFaults('if [ -n "$CI" ]; then exit 0; fi\nexec bun run check'), [
    "This hook holds 2 commands.",
  ]);
});

void test("a hook with no command, or one that calls no TypeScript file, is a fault", () => {
  assert.deepEqual(hookFaults("# exec bun run check"), ["This hook holds 0 commands."]);
  for (const line of [
    "echo done",
    "exec bun run words",
    "exec bun run gone",
    "exec bun run words.ts",
    "exec bun run check $(sh other.sh)",
    "exec bun run check `sh other.sh`",
    "bun checks/main.ts > /dev/null",
    "bun checks/main.ts || true",
    "exit 0; bun checks/main.ts",
  ])
    assert.deepEqual(hookFaults(line), ["This hook calls no TypeScript file."], line);
});
