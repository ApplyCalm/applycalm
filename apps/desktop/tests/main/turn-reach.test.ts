import assert from "node:assert/strict";
import { test } from "node:test";
import { BrowserWithHelpers, oneReach } from "../../src/main/turn-reach.ts";

/** A turn's two reaches over makers that count their calls, as `toolsOf` hands them. */
const counted = () => {
  const made = { browser: 0, helpers: 0 };
  const reach = oneReach(
    () => ++made.browser,
    () => ({ helpers: ++made.helpers }),
  );
  return { made, reach };
};

void test("a turn takes the browser as often as it asks, and helpers once however often it asks", () => {
  const browsing = counted();
  assert.deepEqual([browsing.reach.browser(), browsing.reach.browser()], [1, 2]);
  const helped = counted();
  const first = helped.reach.helpers();
  assert.equal(helped.reach.helpers(), first);
  assert.deepEqual(helped.made, { browser: 0, helpers: 1 });
});

// A helper reads the profile, so a turn that opens pages starts none (ARCHITECTURE §3.6).
void test("a turn that took the browser is refused helpers, and one that took helpers the browser", () => {
  const browsing = counted();
  browsing.reach.browser();
  assert.throws(() => browsing.reach.helpers(), BrowserWithHelpers);
  assert.deepEqual(browsing.made, { browser: 1, helpers: 0 });
  const helped = counted();
  helped.reach.helpers();
  assert.throws(() => helped.reach.browser(), BrowserWithHelpers);
  assert.deepEqual(helped.made, { browser: 0, helpers: 1 });
});
