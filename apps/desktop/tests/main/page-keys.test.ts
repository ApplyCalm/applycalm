// The keys the app takes from a web page of the browser's, and those the page keeps.
import assert from "node:assert/strict";
import { test } from "node:test";
import { leavesPage, takenByApp } from "../../src/main/page-keys.ts";

const input = (
  key: string,
  code: string,
  held: Partial<Parameters<typeof takenByApp>[0]> = {},
) => ({
  type: "keyDown" as const,
  key,
  code,
  meta: false,
  control: false,
  alt: false,
  shift: false,
  isComposing: false,
  ...held,
});
const taken = (...press: Parameters<typeof input>) => takenByApp(input(...press), true);

void test("the app takes its own shortcuts from the page", () => {
  for (const [key, code] of [
    ["k", "KeyK"],
    ["n", "KeyN"],
    ["b", "KeyB"],
    ["l", "KeyL"],
    [",", "Comma"],
    ["1", "Digit1"],
    ["9", "Digit9"],
  ] as const)
    assert.ok(taken(key, code, { meta: true }), key);
  assert.ok(taken("{", "BracketLeft", { meta: true, shift: true }));
  assert.ok(taken("}", "BracketRight", { meta: true, shift: true }));
  assert.ok(taken("M", "KeyM", { meta: true, shift: true }));
  assert.ok(taken("F6", "F6"));
  assert.ok(taken("F6", "F6", { shift: true }));
  assert.deepEqual(taken("k", "KeyK", { meta: true }), {
    key: "k",
    code: "KeyK",
    metaKey: true,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
  });
});

void test("every other key stays with the page", () => {
  assert.equal(taken("k", "KeyK"), undefined);
  assert.equal(taken("1", "Digit1"), undefined);
  assert.equal(taken("Enter", "Enter"), undefined);
  assert.equal(taken("Enter", "Enter", { meta: true }), undefined);
  for (const [key, code] of [
    ["f", "KeyF"],
    ["c", "KeyC"],
    ["v", "KeyV"],
    ["r", "KeyR"],
    ["[", "BracketLeft"],
    ["0", "Digit0"],
  ] as const)
    assert.equal(taken(key, code, { meta: true }), undefined, key);
  assert.equal(taken("k", "KeyK", { control: true }), undefined);
  assert.equal(taken("k", "KeyK", { meta: true, isComposing: true }), undefined);
  assert.equal(
    takenByApp({ ...input("k", "KeyK", { meta: true }), type: "keyUp" }, true),
    undefined,
  );
});

const press = (key: string, code: string) => {
  const found = taken(key, code, { meta: true });
  assert.ok(found);
  return found;
};

void test("showing the sidebar leaves the keys in the page, and the others bring them to the app", () => {
  assert.equal(leavesPage(press("b", "KeyB"), true), false);
  assert.equal(leavesPage(press("k", "KeyK"), true), true);
});
