import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { badgeOf, TABS, tabNamed } from "../../src/tabs/tab-list.ts";

void test("the bar has what needs the person first and Settings last", () => {
  deepEqual(TABS, ["needsYouTab", "settingsTab"]);
});

void test("a tab is found by the name the phone's own bar reports", () => {
  equal(tabNamed("settingsTab"), "settingsTab");
  equal(tabNamed("applicationsTab"), undefined);
});

void test("the count shows once something waits, and never grows wider than two digits", () => {
  equal(badgeOf(0), undefined);
  equal(badgeOf(4), "4");
  equal(badgeOf(99), "99");
  equal(badgeOf(240), "99+");
});
