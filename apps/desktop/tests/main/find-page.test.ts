// Reading the page the person has open for its jobs (ARCHITECTURE §6.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { readList } from "../../src/main/find-page.ts";

void test("a page that goes away while it is read counts as unreadable, and the error is told", async () => {
  const gone = new Error("Frame was detached");
  const failed: unknown[] = [];
  const aside = () => Promise.reject(gone);
  const read = await readList({ aside }, new Set(), (error) => failed.push(error));
  assert.deepEqual(read, { refused: "unreadable" });
  assert.deepEqual(failed, [gone]);
});
