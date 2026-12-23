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

void test("mod+Shift+[ and mod+Shift+] go to the application before and after, and stop at the ends", () => {
  assert.equal(goes("b", "{", "BracketLeft", true), "#workspace/a");
  assert.equal(goes("b", "}", "BracketRight", true), "#workspace/c");
  assert.equal(goes("a", "{", "BracketLeft", true), undefined);
  assert.equal(goes("c", "}", "BracketRight", true), undefined);
  assert.equal(goes("b", "[", "BracketLeft"), undefined);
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
