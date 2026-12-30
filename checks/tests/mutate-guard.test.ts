import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { importsOf } from "../check-changed.ts";
import { GUARD } from "../guard-coverage.ts";
import {
  copyGuard,
  jobsOf,
  mutantsOf,
  mutate,
  outcomeOf,
  runTests,
  TESTS,
} from "../mutate-guard.ts";

/** It starts Bun, which can pass Bun's 5 seconds on a busy machine. */
const SLOW = { timeout: 60_000 };

const changes = (text: string) => mutantsOf(text).map((mutant) => mutate(text, mutant));

void test("each operator, truth and number is changed on its own", () => {
  assert.deepEqual(changes("a === b && !c;"), [
    "a !== b && !c;",
    "a === b || !c;",
    "a === b && c;",
  ]);
  assert.deepEqual(changes("x.some(y) || true;"), [
    "x.every(y) || true;",
    "x.some(y) && true;",
    "x.some(y) || false;",
  ]);
  assert.deepEqual(changes("n >= 40;"), ["n > 40;", "n >= 41;"]);
});

void test("words, patterns, comments and types are left as they are", () => {
  const text = [
    "// a === b",
    'const words = ["a && b", `1 < 2`];',
    "const pattern = /a||b!c[/]1/u;",
    "type Kind = 1 | 2;",
    "export interface Shape {",
    "  readonly on: true;",
    "}",
    "const arrow = (a: string): boolean => a.length;",
  ].join("\n");
  assert.deepEqual(mutantsOf(text), []);
});

void test("a word in single quotes, and each field of a type over several lines, is left", () => {
  const text = [
    "const words = ['true or \"42\"', \"it's 1 < 2\", /don't/u, 'a && b'];",
    "export interface Shape {",
    "  readonly name: string;",
    "",
    "  readonly on: true;",
    "}",
    "type Sort =",
    "  | { readonly kind: 1; readonly on: true }",
    "  | {",
    "      readonly kind: 2;",
    "    };",
    "export type Pair = {",
    "  readonly first: string;",
    "  readonly second: 3;",
    "};",
    'const accept = "*/*";',
    "",
  ].join("\n");
  assert.deepEqual(mutantsOf(text), []);
  assert.deepEqual(changes(`${text}const on = true; // Why.\n`), [
    `${text}const on = false; // Why.\n`,
  ]);
});

void test("a type over several lines is left whatever its shape, and the code after it is not", () => {
  const types = [
    'type Form = Pick<\n  Options,\n  "enabled"\n> & { readonly required: true };',
    "export type Pair = [\n  number,\n  1,\n] | [\n  2,\n];",
    "type Ask = (\n  on: true,\n) => 1 | 2;",
    "interface Wide extends Pick<Form, 1> {\n  readonly on: true;\n}",
    "type Kind = 1 | 2;",
  ];
  for (const type of types)
    assert.deepEqual(changes(`${type}\n/* Why. */ export const on = true;\n`), [
      `${type}\n/* Why. */ export const on = false;\n`,
    ]);
});

void test("a quote in a pattern hides no code after it, and a template's own code is changed", () => {
  assert.deepEqual(changes("return /'/.test(a) && b; // It's 1"), [
    "return /'/.test(a) || b; // It's 1",
  ]);
  assert.deepEqual(changes("const f = (a) => /don't/.test(a) || b;"), [
    "const f = (a) => /don't/.test(a) && b;",
  ]);
  assert.deepEqual(changes("const t = `1 ${a === b ? `2 && 3` : c} 4`;"), [
    "const t = `1 ${a !== b ? `2 && 3` : c} 4`;",
  ]);
});

void test("a type named in any letters, and one inside another, is left", () => {
  assert.deepEqual(mutantsOf("type $Kind = 1 | 2;\ninterface Ärea {\n  on: true;\n}\n"), []);
  assert.deepEqual(changes("type Kind = 1\ntype Side = 2;\nconst on = true;"), [
    "type Kind = 1\ntype Side = 2;\nconst on = false;",
  ]);
  assert.deepEqual(changes('export type { Kind } from "./kind.ts";\nconst on = true;'), [
    'export type { Kind } from "./kind.ts";\nconst on = false;',
  ]);
});

const ended = (code: number, output: string, late = false) => outcomeOf({ code, output, late });

void test(
  "a change is caught by a failed test or an endless loop, and by nothing else",
  SLOW,
  () => {
    const root = mkdtempSync(join(tmpdir(), "applycalm-outcome-"));
    try {
      // Bun says itself how it ends, as another version may say it in other words.
      const of = (code: string) => {
        writeFileSync(join(root, "a.test.ts"), `import { test } from "bun:test";\n${code}\n`);
        const run = spawnSync("bun", ["test", "--bail", "./a.test.ts"], {
          cwd: root,
          encoding: "utf8",
        });
        return ended(run.status ?? -1, run.stderr);
      };
      assert.equal(of('test("a", () => {});'), "missed");
      assert.equal(of('test("a", () => {\n  throw new Error("no");\n});'), "caught");
      assert.equal(of('throw new Error("as it loads");'), "caught");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    assert.equal(ended(137, "", true), "caught");
    assert.equal(ended(137, ""), "broken");
    assert.equal(ended(1, "error: ENOSPC: no space left on device\n"), "broken");
  },
);

void test("a run past its limit is stopped and counts as caught", SLOW, async () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-limit-"));
  try {
    const run = (code: string, limit: number) => {
      writeFileSync(join(root, "a.test.ts"), `import { test } from "bun:test";\n${code}\n`);
      return runTests(root, ["./a.test.ts"], limit);
    };
    assert.equal(await run('test("a", () => {\n  for (;;);\n});', 1000), "caught");
    assert.equal(await run('test("a", () => {});', SLOW.timeout), "missed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a copy that fails halfway leaves no folder behind", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-half-")));
  const [from, { TMPDIR }] = [process.cwd(), process.env];
  try {
    mkdirSync(join(root, "repository", dirname(GUARD)), { recursive: true });
    mkdirSync(join(root, "temp"));
    process.chdir(join(root, "repository"));
    process.env["TMPDIR"] = join(root, "temp");
    assert.throws(copyGuard, /ENOENT/);
    assert.deepEqual(readdirSync(join(root, "temp")), []);
  } finally {
    process.chdir(from);
    if (TMPDIR === undefined) delete process.env["TMPDIR"];
    else process.env["TMPDIR"] = TMPDIR;
    rmSync(root, { recursive: true, force: true });
  }
});

const filesOf = (asked: readonly string[]) => new Set(jobsOf(asked).map(({ file }) => file));

void test("with no file asked for, each of the guard's own files is changed", () => {
  const withCode = readdirSync(GUARD, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".ts"))
    .map((name) => join(GUARD, name))
    .filter((file) => mutantsOf(readFileSync(file, "utf8")).length > 0);
  // The languages' folder holds more than words, such as which of them write no spaces.
  assert.ok(withCode.includes(join(GUARD, "languages/shape.ts")));
  assert.deepEqual(filesOf([]), new Set(withCode));
  for (const name of ["act.ts", "languages/shape.ts"])
    assert.deepEqual(filesOf([name]), new Set([join(GUARD, name)]));
});

void test("the copy holds what the guard and its tests use from outside its folder", () => {
  const root = copyGuard();
  try {
    const files = [GUARD, TESTS].flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".ts"))
        .map((name) => join(folder, name)),
    );
    // It throws at the first import the copy lacks.
    const imports = importsOf(root, files);
    const used = imports.get(join(TESTS, "mentions.test.ts")) ?? [];
    assert.ok(used.includes("packages/browser-engine/tests/read-lines.ts"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
