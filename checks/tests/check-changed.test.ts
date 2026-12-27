import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { importsOf, linkedTests, testTasks } from "../check-changed.ts";

const FILES = {
  "packages/a/src/base.ts": "export const base = 1;",
  "packages/a/src/words.json": "{}",
  "packages/a/src/middle.ts": 'import { base } from "./base.ts";\nexport const middle = base;',
  "packages/a/src/apart.ts": "export const apart = 1;",
  "packages/a/tests/base.test.ts": 'import { base } from "../src/base.ts";\nvoid base;',
  "packages/a/tests/middle.test.ts":
    'import { middle } from "../src/middle.ts";\nimport words from "../src/words.json";\nvoid [middle, words];',
  "packages/a/tests/apart.test.ts": 'import { apart } from "../src/apart.ts";\nvoid apart;',
};

void test("a change runs its own tests and those of what imports it, and no others", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-changed-"));
  try {
    for (const [file, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    }
    const sources = Object.keys(FILES).filter((file) => file.endsWith(".ts"));
    const linked = (...changed: string[]) =>
      linkedTests(importsOf(root, sources), changed).map((file) => file.split("/").at(-1));
    assert.deepEqual(linked("packages/a/src/base.ts"), ["base.test.ts", "middle.test.ts"]);
    assert.deepEqual(linked("packages/a/src/words.json"), ["middle.test.ts"]);
    assert.deepEqual(linked("packages/a/tests/apart.test.ts"), ["apart.test.ts"]);
    assert.deepEqual(linked("docs/ROADMAP.md"), []);
    assert.equal(linked("package.json").length, 3, "a changed package can change every test");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("each test runs on the program its package uses", () => {
  const tasks = testTasks(["checks/tests/pins.test.ts", "packages/core/tests/a.test.ts"], "el", 2);
  assert.deepEqual(
    tasks.map(({ command, args }) => [command, args.at(-1)]),
    [
      ["bun", "./checks/tests/pins.test.ts"],
      ["el", "packages/core/tests/a.test.ts"],
    ],
  );
});
