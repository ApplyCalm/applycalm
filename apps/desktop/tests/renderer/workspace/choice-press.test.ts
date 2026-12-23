// A held question's Yes or No: one press sends, and a failed send can be pressed again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pressOnce } from "../../../src/renderer/workspace/choice-press.ts";

/** A press record and the states the buttons were set to. */
function buttons() {
  const offs: boolean[] = [];
  return { pressed: { current: false }, offs, setOff: (off: boolean) => offs.push(off) };
}

void test("a second press before the first send settles sends nothing", async () => {
  const { pressed, offs, setOff } = buttons();
  let sends = 0;
  const send = async () => {
    sends += 1;
    await Promise.resolve();
  };
  await Promise.all([pressOnce(pressed, setOff, send), pressOnce(pressed, setOff, send)]);
  assert.equal(sends, 1);
  // A send that went through leaves the buttons off until the card shows the answer.
  await pressOnce(pressed, setOff, send);
  assert.equal(sends, 1);
  assert.deepEqual(offs, [true]);
});

void test("a failed send rises, and the buttons take a press again", async () => {
  const { pressed, offs, setOff } = buttons();
  const failure = new Error("The answer was not saved");
  await assert.rejects(
    pressOnce(pressed, setOff, () => Promise.reject(failure)),
    (error) => error === failure,
  );
  assert.deepEqual(offs, [true, false]);
  let sends = 0;
  await pressOnce(pressed, setOff, async () => {
    sends += 1;
    await Promise.resolve();
  });
  assert.equal(sends, 1);
  assert.deepEqual(offs, [true, false, true]);
});

void test("a send that was refused turns the buttons on again without a failure", async () => {
  const { pressed, offs, setOff } = buttons();
  await pressOnce(pressed, setOff, () => Promise.resolve("refused"));
  assert.deepEqual(offs, [true, false]);
  await pressOnce(pressed, setOff, () => Promise.resolve("kept"));
  assert.deepEqual(offs, [true, false, true]);
});
