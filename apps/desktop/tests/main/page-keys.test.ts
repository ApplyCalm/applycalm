// The keys the app takes from a web page of the browser's, and those the page keeps.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { MenuItemConstructorOptions } from "electron";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { menuTemplate } from "../../src/main/menu.ts";
import {
  leavesPage,
  leavesToAgent,
  menuOnly,
  quitsApp,
  takenByApp,
} from "../../src/main/page-keys.ts";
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
  const mac = "darwin";
  assert.equal(quitsApp(input("q", "KeyQ", { meta: true }), mac), true);
  assert.equal(quitsApp(input("ض", "KeyQ", { meta: true }), mac), true, "on an Arabic layout");
  assert.equal(quitsApp(input("q", "KeyQ", { control: true }), "linux"), true);
  assert.equal(quitsApp(input("q", "KeyQ", { control: true }), "win32"), false, "it has no key");
  assert.equal(quitsApp(input("q", "KeyQ"), mac), false);
  assert.equal(quitsApp(input("v", "KeyV", { meta: true }), mac), false, "a paste fills a field");
});

type Press = ReturnType<typeof input>;
const CMD = { meta: true };
const CTRL = { control: true };
const mod = (mac: boolean) => (mac ? CMD : CTRL);

// What each item of the menu does to a page that hears its shortcut, which Electron gives its role
// (electron_api_menu_roles.cc of 45.7.0). Quit has none on Windows.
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
    for (const key of keysOf(menuTemplate(t, platform, presses))) {
      if (NO_KEY.includes(key)) continue;
      const pressed = (NOTHING[key] ?? CHANGES[key])?.(platform === "darwin");
      assert.ok(pressed, `Say what ${key} of the menu does to a page`);
      const only = key in NOTHING && !(key === "quit" && platform === "win32");
      assert.equal(menuOnly(pressed, platform), only, `${key} on ${platform}`);
    }
  }
});

void test("the menu's shortcuts leave the tab with the agent, but for select all", () => {
  for (const platform of ["darwin", "win32", "linux"] as const) {
    const held = mod(platform === "darwin");
    assert.equal(leavesToAgent(input("c", "KeyC", held), platform), true, "copy");
    assert.equal(leavesToAgent(input("-", "Minus", held), platform), true, "zoom out");
    assert.equal(leavesToAgent(input("a", "KeyA", held), platform), false, "select all");
    assert.equal(leavesToAgent(input("ش", "KeyA", held), platform), false, "on an Arabic layout");
    assert.equal(leavesToAgent(input("v", "KeyV", held), platform), false, "paste");
    assert.equal(leavesToAgent(input("c", "KeyC"), platform), false, "a letter");
  }
});

// Asked of AppKit on macOS 27.3 with such a menu, and read in Chromium's and Electron's source for
// the others, which find an item by the key itself: a digit or a sign of the number pad is another
// key, and a plus is the key beside Backspace with Shift.
const ZOOMS: readonly (readonly [Parameters<typeof input>, mac: boolean, others: boolean])[] = [
  [["+", "Equal", { shift: true }], true, true],
  [["=", "Equal"], false, false],
  [["+", "BracketRight"], true, false],
  [["-", "Minus"], true, true],
  [["-", "Slash"], true, true],
  [["-", "Digit6"], true, false],
  [["0", "Digit0"], true, true],
  [["à", "Digit0"], true, true],
  [["+", "NumpadAdd"], true, false],
  [["-", "NumpadSubtract"], true, false],
  [["0", "Numpad0"], true, false],
];

void test("a zoom key counts as the menu's only where its menu takes it", () => {
  for (const [[key, code, held], onMac, onOthers] of ZOOMS)
    for (const platform of ["darwin", "win32", "linux"] as const) {
      const mac = platform === "darwin";
      const pressed = input(key, code, { ...mod(mac), ...held });
      assert.equal(menuOnly(pressed, platform), mac ? onMac : onOthers, `${code} on ${platform}`);
    }
});

void test("copy is told on an Arabic keyboard, and a key the page alone gets is no shortcut of the menu", () => {
  assert.equal(menuOnly(input("ؤ", "KeyC", CMD), "darwin"), true);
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
    assert.equal(menuOnly(other, "darwin"), false, other.key);
  assert.equal(menuOnly(input("F11", "F11", CTRL), "win32"), false);
  assert.equal(menuOnly(input("h", "KeyH", CTRL), "win32"), false);
});
