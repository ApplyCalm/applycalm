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
