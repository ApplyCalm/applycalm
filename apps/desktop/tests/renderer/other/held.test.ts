// What the page of another computer's application holds on to.
import assert from "node:assert/strict";
import { test } from "node:test";
import { appliedStill, underWay } from "../../../src/renderer/other/held.ts";

void test("a press holds the fields until it ends or the connection is lost", () => {
  const sending = { name: "startWaiting", input: "7" } as const;
  assert.equal(underWay({ old: false, sending }), true);
  // Nobody knows how long the other computer stays away.
  assert.equal(underWay({ old: true, sending }), false);
  assert.equal(underWay({ old: false, sending: undefined }), false);
});

void test("marked as applied lasts until the application works or waits again", () => {
  const marked = { applied: true, quiet: false };
  const stands = appliedStill(marked, true);
  assert.deepEqual(stands, { applied: true, quiet: true });
  assert.equal(appliedStill(stands, true), stands);
  const again = appliedStill(stands, false);
  assert.deepEqual(appliedStill(again, true), { applied: false, quiet: true });
});
