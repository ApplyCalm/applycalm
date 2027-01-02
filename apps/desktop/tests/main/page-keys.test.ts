// The keys the app takes from a web page of the browser's, and those the page keeps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { MenuItemConstructorOptions } from "electron";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { menuTemplate } from "../../src/main/menu.ts";
import { leavesPage, menuOnly, quitsApp, takenByApp } from "../../src/main/page-keys.ts";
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

type Press = ReturnType<typeof input>;
const CMD = { meta: true };
const CTRL = { control: true };
const mod = (mac: boolean) => (mac ? CMD : CTRL);

// What each item of the menu does to a page that hears its shortcut, which Electron gives its role.
const NOTHING: Readonly<Record<string, (mac: boolean) => Press>> = {
  copy: (mac) => input("c", "KeyC", mod(mac)),
  selectAll: (mac) => input("a", "KeyA", mod(mac)),
  resetZoom: (mac) => input("0", "Digit0", mod(mac)),
  zoomIn: (mac) => input("+", "Equal", { ...mod(mac), shift: true }),
  zoomOut: (mac) => input("-", "Minus", mod(mac)),
  togglefullscreen: (mac) => (mac ? input("f", "KeyF", { ...CMD, ...CTRL }) : input("F11", "F11")),
  minimize: (mac) => input("m", "KeyM", mod(mac)),
  hide: () => input("h", "KeyH", CMD),
  hideOthers: () => input("˙", "KeyH", { ...CMD, alt: true }),
  quit: (mac) => input("q", "KeyQ", mod(mac)),
};
const CHANGES: Readonly<Record<string, (mac: boolean) => Press>> = {
  undo: (mac) => input("z", "KeyZ", mod(mac)),
  redo: (mac) => input("Z", "KeyZ", { ...mod(mac), shift: true }),
  cut: (mac) => input("x", "KeyX", mod(mac)),
  paste: (mac) => input("v", "KeyV", mod(mac)),
  "Shift+Cmd+V": () => input("V", "KeyV", { ...CMD, shift: true }),
};
const NO_KEY = ["about", "services", "unhide", "delete", "zoom", "front", "windowMenu"];

/** The role of each item of `template`, or its own shortcut. One with neither has no key. */
const keysOf = (template: readonly MenuItemConstructorOptions[]): string[] =>
  template.flatMap(({ role, accelerator, submenu }) => [
    ...((role ?? accelerator) ? [String(role ?? accelerator)] : []),
    ...(Array.isArray(submenu) ? keysOf(submenu) : []),
  ]);

void test("a shortcut of the menu that changes nothing in the page is told from one that can", async () => {
  const { t } = await startMainI18n("en");
  const presses = { inline: () => undefined, update: () => undefined };
  for (const platform of ["darwin", "win32", "linux"] as const) {
    const mac = platform === "darwin";
    for (const key of keysOf(menuTemplate(t, platform, presses))) {
      if (NO_KEY.includes(key)) continue;
      const pressed = NOTHING[key] ?? CHANGES[key];
      assert.ok(pressed, `Say what ${key} of the menu does to a page`);
      assert.equal(menuOnly(pressed(mac), mac), key in NOTHING, `${key} on ${platform}`);
    }
  }
});

void test("the zoom and copy are told on other keyboards, and a key the page alone gets is none of them", () => {
  for (const shortcut of [
    input("+", "BracketRight", CMD),
    input("=", "Equal", CMD),
    input("à", "Digit0", CMD),
    input("ؤ", "KeyC", CMD),
  ])
    assert.equal(menuOnly(shortcut, true), true, shortcut.key);
  for (const other of [
    input("Enter", "Enter"),
    input("Enter", "Enter", CMD),
    input(" ", "Space"),
    input("c", "KeyC"),
    input("c", "KeyC", CTRL),
    input("C", "KeyC", { ...CMD, shift: true }),
    input("ß", "Minus", CMD),
    input("f", "KeyF", CTRL),
    input("F11", "F11"),
  ])
    assert.equal(menuOnly(other, true), false, other.key);
  assert.equal(menuOnly(input("F11", "F11", CTRL), false), false);
  assert.equal(menuOnly(input("h", "KeyH", CTRL), false), false);
});
