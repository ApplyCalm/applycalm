import assert from "node:assert/strict";
import { test } from "node:test";
import { BrowserWithHelpers, oneReach } from "../../src/main/turn-reach.ts";

/** A turn's reaches over makers that count their calls, as `toolsOf` hands them. */
const counted = () => {
  const made = { browser: 0, drive: 0, helpers: 0, page: 0 };
  const reach = oneReach({
    browser: () => ++made.browser,
    drive: () => ++made.drive,
    helpers: () => ({ helpers: ++made.helpers }),
    page: () => ++made.page,
  });
  return { made, reach };
};

void test("a turn takes the browser as often as it asks, and helpers once however often it asks", () => {
  const browsing = counted();
  assert.deepEqual([browsing.reach.browser(), browsing.reach.browser()], [1, 2]);
  const helped = counted();
  const first = helped.reach.helpers();
  assert.equal(helped.reach.helpers(), first);
  assert.deepEqual(helped.made, { browser: 0, drive: 0, helpers: 1, page: 0 });
});

// A helper reads the profile, so a turn that opens pages starts none (ARCHITECTURE §3.6).
void test("a turn that took the browser is refused helpers, and one that took helpers the browser", () => {
  const browsing = counted();
  browsing.reach.browser();
  assert.throws(() => browsing.reach.helpers(), BrowserWithHelpers);
  assert.deepEqual(browsing.made, { browser: 1, drive: 0, helpers: 0, page: 0 });
  const helped = counted();
  helped.reach.helpers();
  assert.throws(() => helped.reach.browser(), BrowserWithHelpers);
  assert.deepEqual(helped.made, { browser: 0, drive: 0, helpers: 1, page: 0 });
});

// The tab's page and its driving reach the tab as the browser does, as a fill turn takes all three.
void test("a turn that took helpers is refused the tab's page and driving, and one that took either is refused helpers", () => {
  const helped = counted();
  helped.reach.helpers();
  assert.throws(() => helped.reach.page(), BrowserWithHelpers);
  assert.throws(() => helped.reach.drive(), BrowserWithHelpers);
  assert.deepEqual(helped.made, { browser: 0, drive: 0, helpers: 1, page: 0 });
  const filling = counted();
  assert.deepEqual(
    [filling.reach.drive(), filling.reach.page(), filling.reach.browser()],
    [1, 1, 1],
  );
  const read = counted();
  read.reach.page();
  assert.throws(() => read.reach.helpers(), BrowserWithHelpers);
  const driven = counted();
  driven.reach.drive();
  assert.throws(() => driven.reach.helpers(), BrowserWithHelpers);
  assert.deepEqual(driven.made, { browser: 0, drive: 1, helpers: 0, page: 0 });
});

void test("a turn whose browser failed to open, or that was refused once, is refused helpers again", () => {
  const made = { helpers: 0 };
  const reach = oneReach({
    browser: () => {
      throw new Error("The tab is gone");
    },
    drive: () => 0,
    helpers: () => ({ helpers: ++made.helpers }),
    page: () => 0,
  });
  assert.throws(() => reach.browser(), /The tab is gone/u);
  assert.throws(() => reach.helpers(), BrowserWithHelpers);
  assert.throws(() => reach.helpers(), BrowserWithHelpers);
  assert.equal(made.helpers, 0);
});

void test("a turn whose helpers failed to start is refused the tab by its tools, its driving and its page", () => {
  const made = { tab: 0 };
  const reach = oneReach({
    browser: () => ++made.tab,
    drive: () => ++made.tab,
    helpers: () => {
      throw new Error("No helper could start");
    },
    page: () => ++made.tab,
  });
  assert.throws(() => reach.helpers(), /No helper could start/u);
  assert.throws(() => reach.browser(), BrowserWithHelpers);
  assert.throws(() => reach.drive(), BrowserWithHelpers);
  assert.throws(() => reach.page(), BrowserWithHelpers);
  assert.equal(made.tab, 0);
});
