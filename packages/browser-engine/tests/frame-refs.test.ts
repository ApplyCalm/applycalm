// Which refs of a read go when a frame of its page loads another document (ARCHITECTURE §4.4). The
// frames themselves are read on a real tab in apps/desktop/tests/e2e/act-yes.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { refsIn } from "../src/frame-refs.ts";

void test("a read keeps the refs of the frames that stand, and of controls the page hides", () => {
  const read = new Map(["e7", "f2e7", "f21e7", "h3"].map((ref) => [ref, `shown as ${ref}`]));
  const left = (...frames: string[]) => [...refsIn(read, new Set(frames)).keys()];
  assert.deepEqual(left("", "f2", "f21"), ["e7", "f2e7", "f21e7", "h3"]);
  assert.deepEqual(left("", "f21"), ["e7", "f21e7", "h3"]);
  assert.deepEqual(left("f2"), ["f2e7", "h3"]);
  // A hidden control's ref is never given again, so it names nothing new when its frame went.
  assert.deepEqual(left(), ["h3"]);
});
