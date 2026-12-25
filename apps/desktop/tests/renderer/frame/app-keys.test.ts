// Where the app's shortcuts go: Settings, and the applications of the sidebar in its order, as T3
// Code's thread.previous, thread.next and thread.jump do.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addressOf } from "../../../src/renderer/frame/app-keys.ts";

const rows = ["a", "b", "c"].map((id) => ({ id, href: `#workspace/${id}` }));
const press = (key: string, code: string, shiftKey = false) => ({
  key,
  code,
  metaKey: true,
  ctrlKey: false,
  altKey: false,
  shiftKey,
});
const goes = (openId: string | undefined, ...keys: Parameters<typeof press>) =>
  addressOf(press(...keys), true, { base: "#", rows, openId });

void test("mod+, opens Settings, on an Arabic layout too", () => {
  assert.equal(goes("a", ",", "Comma"), "#settings");
  assert.equal(goes("a", "و", "Comma"), "#settings");
});

void test("mod+U opens the Usage page, on an Arabic layout too", () => {
  assert.equal(goes("a", "u", "KeyU"), "#settings/usage");
  assert.equal(goes("a", "ع", "KeyU"), "#settings/usage");
  assert.equal(goes("a", "u", "KeyU", true), undefined);
});

void test("mod+Shift+[ and mod+Shift+] go to the application before and after, and stop at the ends", () => {
  assert.equal(goes("b", "{", "BracketLeft", true), "#workspace/a");
  assert.equal(goes("b", "}", "BracketRight", true), "#workspace/c");
  assert.equal(goes("a", "{", "BracketLeft", true), undefined);
  assert.equal(goes("c", "}", "BracketRight", true), undefined);
  assert.equal(goes("b", "[", "BracketLeft"), undefined);
});

void test("a sign with a shortcut of its own is never read by its key's place", () => {
  // On a French keyboard the comma lies on the M key, and the minus, which zooms out, on the 6.
  assert.equal(goes("a", ",", "KeyM"), "#settings");
  const six = Array.from({ length: 6 }, (_, at) => ({ id: `${at}`, href: `#workspace/${at}` }));
  const opens = (key: string, code: string) =>
    addressOf(press(key, code), true, { base: "#", rows: six, openId: undefined });
  assert.equal(opens("-", "Digit6"), undefined);
  assert.equal(opens("+", "Digit1"), undefined, "a Czech keyboard's plus, which zooms in");
  assert.equal(opens(",", "Digit2"), "#settings");
  assert.equal(opens("(", "Digit5"), "#workspace/4");
  assert.equal(opens("-", "Comma"), undefined);
});

void test("with no application open they start at the ends of the list", () => {
  assert.equal(goes(undefined, "}", "BracketRight", true), "#workspace/a");
  assert.equal(goes(undefined, "{", "BracketLeft", true), "#workspace/c");
});

void test("mod+1 to mod+9 open the application at that place, by the digit or its key", () => {
  assert.equal(goes("a", "2", "Digit2"), "#workspace/b");
  assert.equal(goes("a", "é", "Digit2"), "#workspace/b");
  assert.equal(goes("a", "4", "Digit4"), undefined);
  assert.equal(goes("a", "0", "Digit0"), undefined);
  assert.equal(goes("a", "2", "Digit2", true), undefined);
});
