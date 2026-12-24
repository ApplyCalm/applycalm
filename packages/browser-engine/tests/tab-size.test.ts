// Where a tab's view sits while the person's phone holds it (ARCHITECTURE §8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { phoneBounds } from "../src/tab-size.ts";

const PHONE = { width: 390, height: 640 };
const PANE = { x: 700, y: 80, width: 600, height: 900 };
const BEFORE = { x: 10, y: 20, width: 600, height: 900 };

void test("a tab has the phone's size in the middle of the pane", () => {
  assert.deepEqual(phoneBounds(PHONE, 1, PANE, BEFORE), {
    x: 805,
    y: 80,
    width: 390,
    height: 640,
  });
});

void test("the page keeps the phone's width at another zoom", () => {
  assert.deepEqual(phoneBounds(PHONE, 1.5, PANE, BEFORE), {
    x: 708,
    y: 80,
    width: 585,
    height: 900,
  });
});

void test("a tab never reaches out of a pane smaller than the phone", () => {
  const small = { x: 700, y: 80, width: 300, height: 500 };
  assert.deepEqual(phoneBounds(PHONE, 1, small, BEFORE), small);
});

void test("a tab the app does not show has the phone's size where it was", () => {
  assert.deepEqual(phoneBounds(PHONE, 1, undefined, BEFORE), {
    x: 10,
    y: 20,
    width: 390,
    height: 640,
  });
});

void test("a phone that names a tiny size gets a page that still shows a form", () => {
  assert.deepEqual(phoneBounds({ width: 1, height: 1 }, 1, undefined, BEFORE), {
    x: 10,
    y: 20,
    width: 200,
    height: 200,
  });
});
