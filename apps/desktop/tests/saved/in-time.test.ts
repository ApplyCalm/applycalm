import assert from "node:assert/strict";
import { test } from "node:test";
import { errors } from "playwright-core";
import { inTime } from "./in-time.ts";

void test("a wait says whether its time was enough, and any other failure rises", async () => {
  assert.equal(await inTime(Promise.resolve()), true);
  const late = new errors.TimeoutError("page.waitForLoadState: Timeout 30000ms exceeded.");
  assert.equal(await inTime(Promise.reject(late)), false);
  const closed = new Error("Target page, context or browser has been closed");
  await assert.rejects(inTime(Promise.reject(closed)), closed);
});
