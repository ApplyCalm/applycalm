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
import { changedTests, importsOf, linkedTests, READERS, testTasks } from "../check-changed.ts";
import { gitIn } from "../lib.ts";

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
  "packages/a/tests/names.test.ts":
    'void ["./شكل.txt", "./شكل واحد.txt", "./two words.txt", "./كتب/café.txt"];',
  "packages/a/tests/شكل.txt": "",
  "packages/a/tests/شكل واحد.txt": "",
  "packages/a/tests/two words.txt": "",
  "packages/a/tests/كتب/café.txt": "",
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
    for (const read of ["شكل.txt", "شكل واحد.txt", "two words.txt", "كتب/café.txt"])
      assert.deepEqual(linked(`packages/a/tests/${read}`), ["names.test.ts"], read);
    assert.deepEqual(linked("packages/a/src/helper.ts"), ["starts.test.ts"]);
    assert.equal(linked("package.json").length, 6, "a changed package can change every test");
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
  assert.deepEqual(linkedTests(every, ["apps/mobile/src/when.ts"]), [
    "apps/desktop/tests/main/electron-security.test.ts",
    "apps/mobile/tests/engine.test.ts",
    "packages/browser-engine/tests/browser-profiles.test.ts",
    "packages/browser-engine/tests/pictures.test.ts",
    "packages/browser-engine/tests/remote-press.test.ts",
  ]);
  assert.deepEqual(linkedTests(every, ["apps/desktop/tests/e2e/find.e2e.ts"]), [
    "apps/desktop/tests/e2e/shots-folder.test.ts",
    "apps/desktop/tests/scripts/guard-suite.test.ts",
  ]);
  assert.deepEqual(linkedTests(every, ["apps/desktop/locales/fr/app.json"]), [
    "apps/desktop/tests/renderer/third-language.test.ts",
  ]);
  for (const file of ["src/guard/words.ts", "tests/guard/words.test.ts"])
    assert.ok(
      linkedTests(every, [`packages/browser-engine/${file}`]).includes(
        "checks/tests/mutate-guard.test.ts",
      ),
      file,
    );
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

void test("a change of a test, or of what it uses, runs the test that starts it", () => {
  const imports = new Map([
    ["checks/red-check.ts", []],
    ["checks/tests/red-check.test.ts", ["checks/red-check.ts"]],
    ["checks/tests/git-elsewhere.test.ts", []],
  ]);
  const both = ["checks/tests/git-elsewhere.test.ts", "checks/tests/red-check.test.ts"];
  assert.deepEqual(linkedTests(imports, ["checks/tests/red-check.test.ts"]), both);
  assert.deepEqual(linkedTests(imports, ["checks/red-check.ts"]), both);
});

void test("a file that is gone or has a new name still runs the test that names it", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-gone-")));
  try {
    const run = (args: readonly string[]) => gitIn(root, args);
    mkdirSync(join(root, "packages/a/tests"), { recursive: true });
    const reader = "packages/a/tests/reads.test.ts";
    const read = "packages/a/tests/shape.txt";
    writeFileSync(join(root, reader), 'void "./shape.txt";');
    writeFileSync(join(root, read), "One and the same text, long enough to be known again.");
    run(["init", "--quiet"]);
    run(["add", "--all"]);
    const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
    run([...who, "commit", "--quiet", "-m", "Start"]);
    assert.deepEqual(changedTests(root, run), { changed: [], tests: [] });
    run(["mv", read, "packages/a/tests/شكل.txt"]);
    const changed = [read, "packages/a/tests/شكل.txt"];
    assert.deepEqual(changedTests(root, run), { changed, tests: [reader] });
    // The same before the change is staged.
    run(["reset", "--quiet"]);
    const found = changedTests(root, run);
    assert.deepEqual([found.changed.toSorted(), found.tests], [changed, [reader]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
