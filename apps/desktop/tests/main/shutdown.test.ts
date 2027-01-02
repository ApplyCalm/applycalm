// A computer that shuts down while ApplyCalm runs (ARCHITECTURE §8). On Linux the system waits for
// the app only when it asks, and ends all its programs at once when it does not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdsShutdown } from "../../src/main/shutdown.ts";

void test("Linux waits with a shutdown until the app's own quit is done", () => {
  let held = 0;
  holdsShutdown({ preventDefault: () => (held += 1) }, "linux");
  assert.equal(held, 1);
});

void test("an event that cannot hold the shutdown is an error, and no silent end", () => {
  assert.throws(() => holdsShutdown(undefined, "linux"), TypeError);
});
