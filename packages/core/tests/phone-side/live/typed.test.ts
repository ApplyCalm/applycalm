import assert from "node:assert/strict";
import { test } from "node:test";
import { changeTo, type Strike, unitsOf } from "../../../src/phone-side/live/typed.ts";

const back = { type: "key", key: "Backspace" } as const;
const types = (text: string): Strike => ({ type: "text", text });
const change = (from: string, to: string) => changeTo(unitsOf(from), unitsOf(to)).strikes;

void test("a text that goes on sends its new end, and one the keyboard corrected its changed end", () => {
  assert.deepEqual(change("", "Nour"), [types("Nour")]);
  assert.deepEqual(change("Nou", "Nour "), [types("r ")]);
  assert.deepEqual(change("teh", "the "), [back, back, types("he ")]);
  assert.deepEqual(change("おおさか", "大阪"), [back, back, back, back, types("大阪")]);
  assert.deepEqual(change("مرحبا", "مرحب"), [back]);
  assert.deepEqual(change("same", "same"), []);
});

void test("one Backspace takes a whole emoji, and one mark of an Arabic letter", () => {
  for (const emoji of ["👍🏽", "👩🏽‍💻", "🇪🇬", "1️⃣", "❤️"]) assert.deepEqual(unitsOf(emoji), [emoji]);
  assert.deepEqual(change("ok 👩🏽‍💻", "ok "), [back]);
  assert.deepEqual(unitsOf("سّ").length, 2);
  assert.deepEqual(unitsOf("12"), ["1", "2"]);
});

void test("a long change goes in parts the computer takes", () => {
  let there = unitsOf("x".repeat(30));
  const wanted = unitsOf(`${"é".repeat(5000)}\nend`);
  const sent: Strike[][] = [];
  for (let turn = 0; turn < 4; turn += 1) {
    const next = changeTo(there, wanted);
    sent.push([...next.strikes]);
    ({ there } = next);
  }
  assert.deepEqual(
    sent.map((strikes) => strikes.map((one) => (one.type === "key" ? "back" : one.text.length))),
    [Array(24).fill("back"), [...Array(6).fill("back"), 4000], [1004], []],
  );
  assert.deepEqual(there, wanted);
});
