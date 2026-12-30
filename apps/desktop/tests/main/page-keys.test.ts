// The keys the app takes from a web page of the browser's, and those the page keeps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { leavesPage, quitsApp, takenByApp } from "../../src/main/page-keys.ts";
import { WIDE } from "../../src/shared/browser.ts";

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
    ["t", "KeyT"],
    [",", "Comma"],
    ["u", "KeyU"],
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

void test("the app takes F6 with Cmd on a Mac and with Ctrl elsewhere, as Settings lists it", () => {
  assert.ok(taken("F6", "F6", { meta: true }));
  assert.ok(taken("F6", "F6", { meta: true, shift: true }));
  assert.equal(taken("F6", "F6", { control: true }), undefined);
  assert.ok(takenByApp(input("F6", "F6", { control: true }), false));
  assert.equal(takenByApp(input("F6", "F6", { meta: true }), false), undefined);
});

void test("every other key stays with the page", () => {
  assert.equal(taken("-", "Digit6", { meta: true }), undefined);
  assert.equal(taken("k", "KeyK"), undefined);
  assert.equal(taken("1", "Digit1"), undefined);
  assert.equal(taken("Enter", "Enter"), undefined);
  assert.equal(taken("Enter", "Enter", { meta: true }), undefined);
  for (const [key, code] of [
    ["c", "KeyC"],
    ["v", "KeyV"],
    ["r", "KeyR"],
    ["[", "BracketLeft"],
    ["0", "Digit0"],
  ] as const)
    assert.equal(taken(key, code, { meta: true }), undefined, key);
  // page-find.ts takes this one.
  assert.equal(taken("f", "KeyF", { meta: true }), undefined);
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

void test("showing the sidebar beside the page leaves the keys there, and the others bring them to the app", () => {
  assert.equal(leavesPage(press("b", "KeyB"), true, WIDE), false);
  assert.equal(leavesPage(press("k", "KeyK"), true, WIDE), true);
});

void test("the sidebar over the panes of a narrow window takes the keys, so Escape closes it", () => {
  assert.equal(leavesPage(press("b", "KeyB"), true, WIDE - 1), true);
  const css = readFileSync(join(import.meta.dirname, "../../../../packages/ui/src/styles.css"));
  assert.match(css.toString("utf8"), new RegExp(`--breakpoint-wide: ${String(WIDE)}px;`));
});

void test("the menu's key for Quit is told from the keys that type in the page", () => {
  assert.equal(quitsApp(input("q", "KeyQ", { meta: true }), true), true);
  assert.equal(quitsApp(input("ض", "KeyQ", { meta: true }), true), true, "on an Arabic layout");
  assert.equal(quitsApp(input("q", "KeyQ", { control: true }), false), true);
  assert.equal(quitsApp(input("q", "KeyQ"), true), false);
  assert.equal(quitsApp(input("v", "KeyV", { meta: true }), true), false, "a paste fills a field");
});
