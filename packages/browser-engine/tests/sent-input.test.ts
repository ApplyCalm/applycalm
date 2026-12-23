// Which input a page hears is one the agent sends it, and which is the person's own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSentAs } from "../src/sent-input.ts";

const mouse = (type: string, x = 100, y = 40) => ({
  method: "Input.dispatchMouseEvent",
  params: { type, x, y, button: "none" },
});
const key = (type: string, code: string, name: string) => ({
  method: "Input.dispatchKeyEvent",
  params: { type, code, key: name },
});
const LETTER = { method: "Input.insertText", params: { text: "ش" } };
const press = { type: "mouseDown", at: { x: 100, y: 40 } };
const enter = { type: "keyDown", key: "Enter", code: "Enter" };

void test("the agent's own press, move and key are known by their kind and their place", () => {
  assert.equal(isSentAs(mouse("mousePressed", 100.6, 39.2), press), true);
  assert.equal(isSentAs(mouse("mouseReleased"), { ...press, type: "mouseUp" }), true);
  for (const type of ["mouseMove", "mouseEnter", "mouseLeave"])
    assert.equal(isSentAs(mouse("mouseMoved"), { ...press, type }), true, type);
  assert.equal(isSentAs(key("rawKeyDown", "Enter", "Enter"), enter), true);
  assert.equal(isSentAs(key("keyUp", "Enter", "Enter"), { ...enter, type: "keyUp" }), true);
  assert.equal(isSentAs(key("keyDown", "", "é"), { ...enter, key: "é", code: "" }), true);
});

void test("the person's press while the agent types, or presses elsewhere, is their own", () => {
  for (const sent of [key("keyDown", "KeyP", "p"), key("char", "KeyP", "p"), LETTER])
    assert.equal(isSentAs(sent, press), false, sent.method);
  assert.equal(isSentAs(mouse("mousePressed", 100, 44), press), false);
  assert.equal(isSentAs(mouse("mouseMoved"), press), false);
  assert.equal(isSentAs(mouse("mouseReleased"), press), false);
});

void test("the person's Enter while the agent types or presses is their own", () => {
  const sent = [
    key("keyDown", "KeyP", "p"),
    key("keyUp", "Enter", "Enter"),
    key("char", "Enter", "Enter"),
    mouse("mousePressed"),
    LETTER,
  ];
  for (const one of sent) assert.equal(isSentAs(one, enter), false, JSON.stringify(one.params));
});

void test("an input that cannot be told apart is the agent's, whose act would wait for it", () => {
  const drag = { method: "Input.dispatchDragEvent", params: { type: "drop", x: 1, y: 1 } };
  assert.equal(isSentAs(drag, press), true);
  assert.equal(isSentAs(drag, enter), true);
  assert.equal(isSentAs({ method: "Input.dispatchMouseEvent", params: {} }, press), true);
});
