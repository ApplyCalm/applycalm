// The More menu's state: when the still picture of the page shows, and when the native view of the
// page stays away after the menu closed.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CLOSED,
  closed,
  covers,
  opened,
  placedBack,
  pressed,
  released,
  stillFor,
} from "../../../src/renderer/workspace/more-menu.ts";

const FORM = "0 https://jobs.example/apply";
const OTHER = "1 https://jobs.example/account";
const open = opened({ src: "data:image/png;base64,AAAA", tab: FORM });

void test("a picture shows only under the tab it is a picture of", () => {
  assert.equal(stillFor(open, FORM), "data:image/png;base64,AAAA");
  assert.equal(stillFor(open, OTHER), undefined);
  assert.equal(stillFor(opened(undefined), FORM), undefined);
  assert.equal(stillFor(CLOSED, FORM), undefined);
});

void test("a press of the pointer closes the menu and holds the picture over the page", () => {
  const held = closed(open, true);
  assert.deepEqual(held, { open: false, still: open.still, held: true });
  assert.equal(covers(held), true);
  // The view is back over the page only after the hold, so a place call that answers in it drops
  // nothing.
  assert.equal(placedBack(held), held);
  const over = released(held);
  assert.deepEqual(over, { open: false, still: open.still, held: false });
  assert.equal(covers(over), false);
  assert.equal(placedBack(over), CLOSED);
});

void test("a second word that the menu closed changes nothing, whatever closed it first", () => {
  const held = closed(open, true);
  // The menu's library may say a close twice, as by the press and then by the focus that left.
  assert.equal(closed(held, false), held);
  const shut = closed(open, false);
  assert.equal(closed(shut, true), shut);
  assert.equal(closed(CLOSED, true), CLOSED);
});

void test("a key closes the menu with no hold, and the picture goes once the view is back", () => {
  const shut = closed(open, false);
  assert.equal(covers(shut), false);
  assert.equal(placedBack(shut), CLOSED);
  assert.equal(released(shut), shut);
});

void test("the open menu keeps its picture through a place call that answers late", () => {
  assert.equal(covers(open), true);
  assert.equal(placedBack(open), open);
});

void test("a menu opened again in the hold ends the hold", () => {
  assert.equal(opened(open.still).held, false);
});

void test("a press is a pointer's, and a click a key made counts none", () => {
  assert.equal(pressed({ type: "pointerdown" }), true);
  assert.equal(pressed({ type: "mousedown" }), true);
  assert.equal(pressed({ type: "click", detail: 1 }), true);
  assert.equal(pressed({ type: "click", detail: 2 }), true);
  // Enter or Space on an item gives a click with no press counted.
  assert.equal(pressed({ type: "click", detail: 0 }), false);
  assert.equal(pressed({ type: "click" }), false);
  assert.equal(pressed({ type: "keydown" }), false);
  assert.equal(pressed({ type: "focusout" }), false);
  assert.equal(pressed(undefined), false);
});
