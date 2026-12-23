// The panes' widths, as T3 Code's resizable sidebar and panel take them (DESIGN.md, Panes).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AGENT,
  agentWidth,
  hidesOnRelease,
  keptFolded,
  keptOpen,
  keptWidth,
  outward,
  restoresOnRelease,
  SIDEBAR,
  sidebarMax,
  sidebarWidth,
} from "../../../src/renderer/frame/pane-widths.ts";

void test("a new sidebar is 248 wide, and a kept width holds while the window has room", () => {
  assert.equal(sidebarWidth(undefined, 1280), 248);
  assert.equal(sidebarWidth(320, 1280), 320);
});

void test("the sidebar stays between its minimum and what leaves the agent pane and browser room", () => {
  assert.equal(sidebarWidth(120, 1280), SIDEBAR.min);
  // 1280 less the agent pane's 360 and the browser's 480.
  assert.equal(sidebarMax(1280), 440);
  assert.equal(sidebarWidth(900, 1280), 440);
  // A window too narrow for the rule keeps the minimum, so the bounds never cross.
  assert.equal(sidebarMax(900), SIDEBAR.min);
});

void test("the agent pane is 400 wide, and drags between 360 and 520", () => {
  assert.equal(agentWidth(undefined, 1032, 1280), 400);
  assert.equal(agentWidth(300, 1032, 1280), AGENT.min);
  assert.equal(agentWidth(700, 1032, 1280), AGENT.max);
});

void test("in a window under the wide breakpoint the agent pane starts at 360", () => {
  assert.equal(agentWidth(undefined, 960, 960), AGENT.min);
  assert.equal(agentWidth(440, 960, 960), 440);
});

void test("the agent pane leaves the browser 480 of the row, and never goes under 360", () => {
  // The row beside a 400 wide sidebar at 1280: 880, of which the browser keeps 480.
  assert.equal(agentWidth(520, 880, 1280), 400);
  assert.equal(agentWidth(520, 700, 1280), AGENT.min);
});

void test("a drag moves an end edge outward to the right, and to the left in Arabic", () => {
  assert.equal(outward(300, 340, false), 40);
  assert.equal(outward(300, 340, true), -40);
  assert.equal(outward(900, 820, true), 80);
});

void test("a release under a quarter of the minimum hides the sidebar, as T3 Code's does", () => {
  assert.equal(hidesOnRelease(SIDEBAR.min / 4 - 1), true);
  assert.equal(hidesOnRelease(SIDEBAR.min / 4), false);
  assert.equal(hidesOnRelease(SIDEBAR.min), false);
});

void test("a drag of the restore handle brings the sidebar back from 48 on", () => {
  assert.equal(restoresOnRelease(47), false);
  assert.equal(restoresOnRelease(48), true);
});

void test("a kept width is read back, and anything else kept is no width", () => {
  assert.equal(keptWidth("312"), 312);
  assert.equal(keptWidth(null), undefined);
  assert.equal(keptWidth("wide"), undefined);
  assert.equal(keptWidth('"312"'), undefined);
  assert.equal(keptWidth("Infinity"), undefined);
});

void test("the sidebar shows unless it was kept hidden", () => {
  assert.equal(keptOpen(null), true);
  assert.equal(keptOpen("false"), false);
  assert.equal(keptOpen("true"), true);
  assert.equal(keptOpen("no"), true);
});

void test("the folders folded last stay folded, and broken storage folds none", () => {
  assert.deepEqual(keptFolded('["3","none"]'), ["3", "none"]);
  for (const text of [null, "", "3", '{"3":true}', "[3]"]) assert.deepEqual(keptFolded(text), []);
});
