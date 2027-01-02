import { equal } from "node:assert/strict";
import { test } from "node:test";
import { asText, badgeOf, countWaiting, tabNamed } from "../../src/tabs/tab-list.ts";

void test("a tab is found by the name the phone's own bar reports", () => {
  equal(tabNamed("settingsTab"), "settingsTab");
  equal(tabNamed("otherTab"), undefined);
});

void test("the count shows once something waits, and never grows wider than two digits", () => {
  equal(badgeOf(0), undefined);
  equal(badgeOf(4), "4");
  equal(badgeOf(99), "99");
  equal(badgeOf(240), "99+");
});

void test("a new CV that waits for the person counts as one more thing", () => {
  const waiting = [{ application: "1" }, { application: "2" }];
  equal(countWaiting({ waiting }), 2);
  equal(countWaiting({ waiting, cvImport: { at: 1, kind: "file", file: "cv.pdf" } }), 3);
  equal(countWaiting({ waiting, cvImport: { at: 1, kind: "reading", file: "cv.pdf" } }), 2);
  equal(countWaiting({ cvImport: { at: 1, kind: "review", file: "cv.pdf" } }), 1);
  // The first list has not come yet.
  equal(countWaiting({}), 0);
});

void test("a count that Android gets is a text to it, which it calls no notifications", () => {
  const text = asText("4");
  equal(/^[0-9]+$/.test(text), false);
  equal(text.replace(/\p{Cf}/gu, ""), "4");
});
