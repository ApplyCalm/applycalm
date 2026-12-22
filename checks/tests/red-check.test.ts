import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { gitIn } from "../lib.ts";
import { planTests, redCheck, runFault } from "../red-check.ts";
import { changesBetween, type PullRequest } from "../tests-changed.ts";

const none: PullRequest = { labels: [], body: "" };
const SOURCE = "packages/sum/src/sum.ts";
const TEST = "packages/sum/tests/sum.test.ts";
const testOf = (expected: number) =>
  `import { test, expect } from "bun:test";\nimport { sum } from "../src/sum.ts";\ntest("sum", () => expect(sum(2, 2)).toBe(${String(expected)}));\n`;

const root = mkdtempSync(join(tmpdir(), "red-check-test-"));
after(() => {
  rmSync(root, { recursive: true, force: true });
});

function commit(files: Readonly<Record<string, string>>): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  gitIn(root, ["add", "."]);
  const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
  gitIn(root, [...who, "commit", "--quiet", "-m", "A step"]);
  return gitIn(root, ["rev-parse", "HEAD"]).trim();
}

gitIn(root, ["init", "--quiet"]);
const base = commit({
  "package.json": '{ "name": "planted", "private": true }\n',
  [SOURCE]: "export const sum = (a: number, b: number) => a - b;\n",
});

/** The verdict on `files` committed on top of the base. */
async function verdictOn(files: Readonly<Record<string, string>>, pull = none) {
  gitIn(root, ["checkout", "--quiet", "--detach", base]);
  const head = commit(files);
  return redCheck({ root, base, head }, pull);
}

const FIXED = "export const sum = (a: number, b: number) => a + b;\n";

void test("a test that fails without the change passes the check", async () => {
  const verdict = await verdictOn({ [SOURCE]: FIXED, [TEST]: testOf(4) });
  assert.deepEqual(verdict, {
    ok: true,
    message: "Changed test files: 1. One or more fails without the change, as the rule asks.",
  });
});

void test("the message does not say that a test beside the failing one fails too", async () => {
  const verdict = await verdictOn({
    [SOURCE]: FIXED,
    [TEST]: testOf(4),
    "packages/sum/tests/one.test.ts":
      'import { test, expect } from "bun:test";\ntest("one", () => expect(1).toBe(1));\n',
  });
  assert.deepEqual(verdict, {
    ok: true,
    message: "Changed test files: 2. One or more fails without the change, as the rule asks.",
  });
});

void test("a test that passes without the change is refused, and a label exempts it", async () => {
  const files = {
    [SOURCE]: `${FIXED}// A note.\n`,
    [TEST]: 'import { test, expect } from "bun:test";\ntest("one", () => expect(1).toBe(1));\n',
  };
  const verdict = await verdictOn(files);
  assert.equal(verdict.ok, false);
  assert.match(verdict.message, /pass without the change: packages\/sum\/tests\/sum\.test\.ts/);
  const labelled = await verdictOn(files, { labels: ["tests-only"], body: "" });
  assert.deepEqual(labelled, { ok: true, message: 'Skipped: the label "tests-only" is set.' });
});

void test("a test that fails with the change too proves nothing", async () => {
  const verdict = await verdictOn({ [SOURCE]: FIXED, [TEST]: testOf(5) });
  assert.equal(verdict.ok, false);
  assert.match(verdict.message, /fail with the change too/);
});

void test("a pull request that changes no test it can run is left to the other job", async () => {
  const noTest = await verdictOn({ [SOURCE]: FIXED });
  assert.equal(noTest.message, "Nothing to run: no test gained a line.");
  const e2e = await verdictOn({ "apps/desktop/tests/e2e/fill.e2e.ts": "export {};\n" });
  assert.equal(
    e2e.message,
    "Nothing to run: only end-to-end tests changed, which this job does not run.",
  );
});

void test("a unit test that passes on the base beside an end-to-end one is left to that one", async () => {
  const verdict = await verdictOn({
    [SOURCE]: `${FIXED}// A note.\n`,
    [TEST]: 'import { test, expect } from "bun:test";\ntest("one", () => expect(1).toBe(1));\n',
    "apps/desktop/tests/e2e/fill.e2e.ts": "export {};\n",
  });
  assert.equal(verdict.ok, true);
  assert.match(verdict.message, /1 changed end-to-end tests, which this job does not run/);
});

void test("a test that only loses lines has nothing to fail, and a name in Arabic is read", async () => {
  const [name, arabic] = ["packages/sum/tests/two.test.ts", "packages/sum/tests/جمع.test.ts"];
  gitIn(root, ["checkout", "--quiet", "--detach", base]);
  const from = commit({ [name]: "// One.\n// Two.\n" });
  const lost = commit({ [name]: "// One.\n" });
  assert.deepEqual(planTests(changesBetween(root, from, lost)).bun, []);
  const added = commit({ [arabic]: "// One.\n" });
  assert.deepEqual(planTests(changesBetween(root, lost, added)).bun, [arabic]);
});

void test("each test goes to the program its suite runs on", () => {
  const paths = [
    "checks/tests/pins.test.ts",
    "packages/core/tests/runs.test.ts",
    "apps/desktop/tests/renderer/frame.test.ts",
    "apps/desktop/tests/e2e/fill.e2e.ts",
    "packages/core/tests/seed.ts",
  ];
  const changes = paths.map((path) => ({
    path,
    removed: false,
    adds: true,
    sameSettings: false,
  }));
  assert.deepEqual(planTests(changes), {
    bun: ["checks/tests/pins.test.ts"],
    electron: ["packages/core/tests/runs.test.ts", "apps/desktop/tests/renderer/frame.test.ts"],
    e2e: 1,
  });
});

const settled = (front: string, text = "Text.") => `---\r\n${front}\r\n---\r\n${text}\r\n`;

void test("a playbook's settings are read with Windows line ends, and ones that cannot be read are code", () => {
  const path = "playbooks/planted.md";
  const sameIn = (before: string, now: string) => {
    gitIn(root, ["checkout", "--quiet", "--detach", base]);
    const from = commit({ [path]: before });
    return changesBetween(root, from, commit({ [path]: now })).map((one) => one.sameSettings);
  };
  const [apply, send] = [settled("buttons: [Apply]"), settled("buttons: [Apply, Send]")];
  assert.deepEqual(sameIn(apply, send), [false]);
  assert.deepEqual(sameIn(apply, settled("buttons: [Apply]", "New text.")), [true]);
  assert.deepEqual(sameIn(apply, apply.replaceAll("\r\n", "\n")), [true]);
  assert.deepEqual(sameIn("Text.\n", "Text, and no settings.\n"), [false]);
});

const result = (name: string, code: number, output: string) => ({ name, code, output, ms: 1 });

void test("only a failed test counts as one, and any other failure is told with its cause", () => {
  for (const output of [
    " 3 pass\n 1 fail\n",
    "\u001B[31m 1 fail\u001B[0m\n",
    "ℹ pass 0\nℹ fail 2\nℹ cancelled 0\n",
    "ℹ fail 0\nℹ cancelled 1\n",
  ])
    assert.equal(runFault([result("bun", 1, output)]), undefined, output);
  assert.equal(runFault([result("bun", 0, " 1 pass\n 0 fail\n")]), undefined);
  for (const broken of [
    result("electron", 127, "Error: spawn electron ENOENT\n"),
    result("bun", 1, 'error: preload not found: "./gone.ts"\n'),
    result("bun", 137, " 3 pass\n 0 fail\n"),
    result("temporary folder", 1, "Could not remove /tmp/x: EACCES\n"),
  ]) {
    const message = runFault([result("bun", 1, " 1 fail\n"), broken]) ?? "";
    assert.ok(message.includes(`${broken.name} ended with ${String(broken.code)}`), message);
    assert.ok(message.includes(broken.output.trim()), message);
  }
});

void test("a runner that stops before its tests on the base is an error, not a failed test", async () => {
  gitIn(root, ["checkout", "--quiet", "--detach", base]);
  const from = commit({ "bunfig.toml": '[test]\npreload = ["./gone.ts"]\n' });
  const head = commit({ "bunfig.toml": "", [SOURCE]: FIXED, [TEST]: testOf(4) });
  const verdict = await redCheck({ root, base: from, head }, none);
  assert.equal(verdict.ok, false);
  assert.match(verdict.message, /bun ended with 1.*preload not found/s);
});

void test("an error the base throws outside its tests is a failure without the change", async () => {
  const source = "packages/sum/src/first.ts";
  gitIn(root, ["checkout", "--quiet", "--detach", base]);
  const from = commit({ [source]: 'export const first = Promise.reject(new Error("none"));\n' });
  const head = commit({
    [source]: "export const first = Promise.resolve(1);\n",
    [TEST]:
      'import { test, expect } from "bun:test";\nimport { first } from "../src/first.ts";\ntest("first", () => expect(first).toBeInstanceOf(Promise));\n',
  });
  const verdict = await redCheck({ root, base: from, head }, none);
  assert.equal(verdict.ok, true, verdict.message);
});

const twice = (by: number) => `export const twice = (a: number) => a * ${String(by)};\n`;

void test("a helper with a changed test of its own is the code under test", async () => {
  const [helper, own] = ["packages/sum/tests/twice.ts", "packages/sum/tests/twice.test.ts"];
  gitIn(root, ["checkout", "--quiet", "--detach", base]);
  const from = commit({ [helper]: twice(3), [own]: "// None yet.\n" });
  const head = commit({
    [helper]: twice(2),
    [own]:
      'import { test, expect } from "bun:test";\nimport { twice } from "./twice.ts";\ntest("twice", () => expect(twice(2)).toBe(4));\n',
  });
  const verdict = await redCheck({ root, base: from, head }, none);
  assert.equal(verdict.ok, true, verdict.message);
});

const testOfTwice = (by: number) =>
  `import { test, expect } from "bun:test";\nimport { twice } from "./twice.ts";\ntest("twice", () => expect(twice(2)).toBe(${String(2 * by)}));\n`;

void test("a helper with a test of its own proves nothing about other code that changed", async () => {
  const [helper, own] = ["packages/sum/tests/twice.ts", "packages/sum/tests/twice.test.ts"];
  gitIn(root, ["checkout", "--quiet", "--detach", base]);
  const from = commit({ [helper]: twice(3), [own]: testOfTwice(3) });
  const head = commit({ [SOURCE]: FIXED, [helper]: twice(2), [own]: testOfTwice(2) });
  const verdict = await redCheck({ root, base: from, head }, none);
  assert.equal(verdict.ok, false, verdict.message);
  assert.match(verdict.message, /pass without the change/);
});

void test("a new helper with no test of its own reaches the base, so a test that proves nothing is refused", async () => {
  const verdict = await verdictOn({
    [SOURCE]: `${FIXED}// A note.\n`,
    "packages/sum/tests/seed.ts": "export const seed = 1;\n",
    [TEST]:
      'import { test, expect } from "bun:test";\nimport { seed } from "./seed.ts";\ntest("one", () => expect(seed).toBe(1));\n',
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.message, /pass without the change/);
});
