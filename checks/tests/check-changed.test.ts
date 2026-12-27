import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { importsOf, linkedTests, READERS, testTasks } from "../check-changed.ts";

const FILES = {
  "packages/a/src/base.ts": "export const base = 1;",
  "packages/a/src/words.json": "{}",
  "packages/a/src/middle.ts": 'import { base } from "./base.ts";\nexport const middle = base;',
  "packages/a/src/apart.ts": "export const apart = 1;",
  "packages/a/tests/base.test.ts": 'import { base } from "../src/base.ts";\nvoid base;',
  "packages/a/tests/middle.test.ts":
    'import { middle } from "../src/middle.ts";\nimport words from "../src/words.json";\nvoid [middle, words];',
  "packages/a/tests/apart.test.ts": 'import { apart } from "../src/apart.ts";\nvoid apart;',
  "packages/a/src/look.css": "",
  "packages/a/src/started.ts": "export const started = 1;",
  "packages/a/tests/program.ts": 'import { started } from "../src/started.ts";\nvoid started;',
  "packages/a/src/helper.ts": "export {};",
  "packages/a/src/starts.ts":
    'export const helper = new URL(\n  built() ? "./helper.js" : "./helper.ts",\n  import.meta.url,\n);',
  "packages/a/tests/starts.test.ts": 'import { helper } from "../src/starts.ts";\nvoid helper;',
  "packages/a/tests/reads.test.ts":
    'void [join(here, "../src/look.css"), join(here, "program.ts"), `${here}/shape.txt`];',
  "packages/a/tests/shape.txt": "",
};

void test("a change runs its own tests and those of what imports it, and no others", () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-changed-"));
  try {
    for (const [file, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    }
    const linked = (...changed: string[]) =>
      linkedTests(importsOf(root, Object.keys(FILES)), changed).map((file) =>
        file.split("/").at(-1),
      );
    assert.deepEqual(linked("packages/a/src/base.ts"), ["base.test.ts", "middle.test.ts"]);
    assert.deepEqual(linked("packages/a/src/words.json"), ["middle.test.ts"]);
    assert.deepEqual(linked("packages/a/tests/apart.test.ts"), ["apart.test.ts"]);
    assert.deepEqual(linked("docs/ROADMAP.md"), []);
    for (const read of ["src/look.css", "src/started.ts", "tests/shape.txt"])
      assert.deepEqual(linked(`packages/a/${read}`), ["reads.test.ts"], read);
    assert.deepEqual(linked("packages/a/src/helper.ts"), ["starts.test.ts"]);
    assert.equal(linked("package.json").length, 5, "a changed package can change every test");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// Bun gives the real path for the first such folder it looks in alone, and /var is a link on macOS.
void test("the imports in each folder reached by a link are those of the folder", () => {
  const real = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-linked-")));
  try {
    const uses = ["one", "two"].map((name) => {
      const src = join(real, name, "packages/a/src");
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, "base.ts"), "export const base = 1;");
      writeFileSync(join(src, "use.ts"), 'import { base } from "./base.ts";\nvoid base;');
      const link = join(real, `${name}-link`);
      symlinkSync(join(real, name), link, "junction");
      return importsOf(link, ["packages/a/src/base.ts", "packages/a/src/use.ts"]).get(
        "packages/a/src/use.ts",
      );
    });
    assert.deepEqual(uses, [["packages/a/src/base.ts"], ["packages/a/src/base.ts"]]);
  } finally {
    rmSync(real, { recursive: true, force: true });
  }
});

void test("a change in a folder a test reads whole runs that test", () => {
  const root = join(import.meta.dirname, "../..");
  for (const file of READERS.keys()) assert.ok(existsSync(join(root, file)), file);
  const every = new Map([...READERS.keys()].map((file): [string, string[]] => [file, []]));
  assert.deepEqual(linkedTests(every, ["playbooks/greenhouse.md"]), [
    "apps/desktop/tests/scripts/playbooks.test.ts",
  ]);
  const security = "apps/desktop/tests/main/electron-security.test.ts";
  assert.ok(linkedTests(every, ["packages/browser-engine/src/site-tab.ts"]).includes(security));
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
