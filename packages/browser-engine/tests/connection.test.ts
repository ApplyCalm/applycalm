// How Playwright's connection to a tab fails (ARCHITECTURE §4.2). One to a real tab is tested in
// apps/desktop/tests/e2e/snapshot.e2e.ts and boxes.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { unlessLate } from "../src/connection.ts";

void test("a connection that ran out of Playwright's own time gives nothing, and any other failure rises", async () => {
  // A page held by a box never answers, so Playwright gives up at the time it was given.
  const silent = { send: () => undefined, close: () => undefined };
  assert.equal(await unlessLate(chromium.connectOverCDP(silent, { timeout: 20 })), undefined);
  const broken = Promise.reject(new Error("Another debugger is attached to the target"));
  await assert.rejects(unlessLate(broken), /Another debugger/);
  assert.equal(await unlessLate(Promise.resolve("open")), "open");
});
