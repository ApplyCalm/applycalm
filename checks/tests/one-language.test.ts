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

void test("a hook with one command passes", () => {
  assert.deepEqual(findHookFaults(".githooks/pre-commit", "#!/bin/sh\nexec bun run check\n"), []);
});

void test("a hook with logic of its own is a fault", () => {
  const hook = '#!/bin/sh\nif [ -n "$CI" ]; then exit 0; fi\nexec bun run check\n';
  assert.equal(findHookFaults(".githooks/pre-commit", hook).length, 1);
});
