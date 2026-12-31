import assert from "node:assert/strict";
import { test } from "node:test";
import { findSteadyTestFaults } from "../steady-tests.ts";

const file = (text: string, path = "apps/desktop/tests/main/store.test.ts") => ({ path, text });
const messagesOf = (text: string, path?: string) =>
  findSteadyTestFaults([file(text, path)]).map((finding) => finding.message);

void test("tests that run every time, and waits for an event, pass", () => {
  const text = [
    'void test("saves", LIMIT, async () => {',
    '  await page.locator("html[dir=rtl]").waitFor();',
    "  const stopped = await Promise.race([exited, new Promise((r) => setTimeout(r, 10_000))]);",
    "});",
  ].join("\n");
  assert.deepEqual(messagesOf(text), []);
});

void test("a skipped, focused or unfinished test is a fault", () => {
  for (const line of [
    'test.skip("saves", () => {});',
    'void test.only("saves", () => {});',
    'describe.skip("store", () => {});',
    'test("saves", { skip: true }, () => {});',
    'test("saves", { only: true }, () => {});',
    'test("saves", { todo: "later" }, () => {});',
    't.skip("not on Linux");',
    "t.todo();",
  ]) {
    assert.deepEqual(messagesOf(line), [
      `Line 1 skips, focuses or leaves a test unfinished: ${line}`,
    ]);
  }
});

void test("a retry or a fixed wait is a fault", () => {
  for (const line of [
    "await page.waitForTimeout(500);",
    "await new Promise((resolve) => setTimeout(resolve, 300));",
    "await sleep(200);",
    'test("saves", { retry: 2 }, () => {});',
  ]) {
    assert.deepEqual(messagesOf(line), [`Line 1 retries or waits a fixed time: ${line}`]);
  }
});

// The checks tests hold these faults as data, so the check reads app and package tests only.
void test("a test helper is read too, and other code is not", () => {
  assert.equal(messagesOf("await sleep(5);", "apps/desktop/tests/e2e/app.ts").length, 1);
  assert.equal(messagesOf("await sleep(5);", "packages/core/tests/db.test.ts").length, 1);
  assert.deepEqual(messagesOf("await sleep(5);", "checks/tests/progress.test.ts"), []);
  assert.deepEqual(messagesOf("await sleep(5);", "apps/desktop/src/main/main.ts"), []);
});

void test("a test file written in TSX is read", () => {
  assert.equal(
    messagesOf('test.skip("draws", () => {});', "apps/desktop/tests/ui/App.test.tsx").length,
    1,
  );
});

void test("options over several lines, and a skip through any test context, are faults", () => {
  assert.deepEqual(messagesOf('test("saves", {\n  skip: true,\n}, () => {});'), [
    'Line 1 skips, focuses or leaves a test unfinished: test("saves", {',
  ]);
  assert.deepEqual(messagesOf('test("saves", (context) => {\n  context.skip("not here");\n});'), [
    'Line 2 skips, focuses or leaves a test unfinished: context.skip("not here");',
  ]);
});

void test("test data that looks like options passes", () => {
  const data =
    'const page = { skip: 10, take: 5 };\nconst task = { todo: "Write CV" };\nconst run = { retries: 0 };';
  assert.deepEqual(messagesOf(data), []);
  assert.deepEqual(messagesOf('test("saves", { skip: false }, () => {});'), []);
});

void test("a fixed wait written another way is a fault", () => {
  for (const line of [
    "await setTimeout(300);",
    "await Bun.sleep(500);",
    "await scheduler.wait(50);",
  ]) {
    assert.deepEqual(messagesOf(line), [`Line 1 retries or waits a fixed time: ${line}`]);
  }
  assert.deepEqual(messagesOf("await new Promise((resolve) =>\n  setTimeout(resolve, 300),\n);"), [
    "Line 1 retries or waits a fixed time: await new Promise((resolve) =>",
  ]);
});

void test("a skip or a wait inside a comment passes", () => {
  assert.deepEqual(messagesOf('// test.skip("saves")\n/* await sleep(5); */'), []);
});

void test("a skip or a wait that a string only writes passes", () => {
  assert.deepEqual(messagesOf(`assert.equal(help, "await sleep(5)");`), []);
  assert.deepEqual(messagesOf(`const example = 'test.skip("saves")';`), []);
  assert.equal(messagesOf('test("a (b) { c", { skip: true }, () => {});').length, 1);
  assert.equal(messagesOf("const a = `${await sleep(5)}`;").length, 1);
});

void test("a wait in a script that a template writes for a page is a fault", () => {
  assert.equal(messagesOf("await page.evaluate(`await sleep(5)`);").length, 1);
});

void test("a wait in a quoted script a page runs is a fault", () => {
  assert.equal(messagesOf('await page.evaluate("await sleep(5)");').length, 1);
  assert.equal(messagesOf("await page.evaluateHandle(\n  'await sleep(5)');").length, 1);
});

void test("a clock held for every test of a file or a group is a fault", () => {
  const hook = ["before(() => {", '  mock.timers.enable({ apis: ["Date"] });', "});"].join("\n");
  assert.deepEqual(messagesOf(hook), [
    'Line 2 holds the clock for every test of the run: mock.timers.enable({ apis: ["Date"] });',
  ]);
  for (const line of ["mock.timers.enable();", "before(() => mock.timers.enable());"])
    assert.deepEqual(messagesOf(line), [
      `Line 1 holds the clock for every test of the run: ${line}`,
    ]);
  const inGroup = [
    "describe('it', () => {",
    "  before(() => {",
    "    mock.timers.enable();",
    "  });",
  ];
  assert.equal(messagesOf([...inGroup, "});"].join("\n")).length, 1);
  // The helper that holds the clock, by its name, as a test file imports it.
  for (const line of ["before(holdClock);", "before(() => holdClock());", "holdClock();"])
    assert.equal(messagesOf(line).length, 1, line);
});

void test("a clock that a test or a hook before each test holds is no fault", () => {
  const inTests = [
    "describe('it', () => {",
    "  before(async () => {",
    "    await open();",
    "  });",
    "  it('waits', () => {",
    "    holdClock();",
    "  });",
    "});",
    "before(async () => {",
    "  await open();",
    "});",
    "export const holdClock = () => mock.timers.enable();",
    'void test("waits", (t) => {',
    "  t.mock.timers.enable();",
    "});",
    "beforeEach(() => {",
    "  mock.timers.enable();",
    "});",
  ].join("\n");
  assert.deepEqual(messagesOf(inTests), []);
});
