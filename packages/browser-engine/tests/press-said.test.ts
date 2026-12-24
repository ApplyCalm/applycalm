// Which press a frame tells of, of those the app heard. A frame that could tell of any other would
// have the app take what one press landed on for what the person pressed next.
import assert from "node:assert/strict";
import { test } from "node:test";
import { landedOn, type Press, pressesIn } from "../src/press-said.ts";

const MAIN = 1;
const said = (pressed: string) => ({
  text: "Application",
  fields: ["name", "email"],
  password: false,
  file: false,
  invalid: false,
  buttons: ["Save and exit", "Submit application"],
  pressed,
});
const SUBMIT = said("Submit application");
const SAVE = said("Save and exit");
const named = (press: Press) => {
  const landed = landedOn(press);
  return typeof landed === "string" ? landed : landed.said.pressed;
};

for (const [name, first, second] of [
  ["Submit, then Save", SUBMIT, SAVE],
  ["Save, then Submit", SAVE, SUBMIT],
] as const) {
  void test(`${name} 250 ms apart each keep their own button, though the page tells late`, () => {
    const presses = pressesIn();
    const one = presses.lands(1_000);
    const two = presses.lands(1_250);
    presses.told({ frame: MAIN, at: 999.6, said: first });
    presses.told({ frame: MAIN, at: 1_249.7, said: second });
    assert.deepEqual([named(one), named(two)], [first.pressed, second.pressed]);
  });

  void test(`${name} are both in doubt when a busy app heard them at once`, () => {
    const presses = pressesIn();
    const one = presses.lands(1_400);
    const two = presses.lands(1_402);
    presses.told({ frame: MAIN, at: 1_000, said: first });
    presses.told({ frame: MAIN, at: 1_250, said: second });
    assert.deepEqual([named(one), named(two)], ["doubt", "doubt"]);
  });

  void test(`${name} are both in doubt when a busy app heard the first as the second came`, () => {
    const presses = pressesIn();
    const one = presses.lands(1_210);
    const two = presses.lands(1_400);
    presses.told({ frame: MAIN, at: 1_000, said: first });
    presses.told({ frame: MAIN, at: 1_200, said: second });
    assert.deepEqual([named(one), named(two)], ["doubt", "doubt"]);
  });
}

void test("a double click a busy app heard late names the one button both clicks name", () => {
  const presses = pressesIn();
  const both = [presses.lands(1_400), presses.lands(1_402)];
  presses.told({ frame: MAIN, at: 1_000, said: SUBMIT });
  presses.told({ frame: MAIN, at: 1_120, said: SUBMIT });
  assert.deepEqual(both.map(named), ["Submit application", "Submit application"]);
});

void test("a press in a frame, which tells of none, never takes the button of the one before", () => {
  const presses = pressesIn();
  const both = [presses.lands(1_400), presses.lands(1_402)];
  presses.told({ frame: MAIN, at: 1_000, said: SUBMIT });
  assert.deepEqual(both.map(named), ["doubt", "doubt"]);
});

void test("a page tells of nothing by a press the app did not hear", () => {
  const presses = pressesIn();
  const press = presses.lands(2_100);
  // The clock went back or on between, or a script of the page's process made it up.
  for (const at of [1_000, 2_200]) presses.told({ frame: MAIN, at, said: SUBMIT });
  assert.equal(named(press), "untold");
});

void test("the app keeps no more than the last few presses in a page", () => {
  const presses = pressesIn();
  const [first, second] = Array.from({ length: 6 }, (_, nth) => presses.lands(nth * 2_000));
  assert.ok(first !== undefined && second !== undefined);
  presses.told({ frame: MAIN, at: 0, said: SAVE });
  presses.told({ frame: MAIN, at: 2_000, said: SUBMIT });
  assert.deepEqual([named(first), named(second)], ["untold", "Submit application"]);
});

void test("the app keeps no press of a page that left for another", () => {
  const presses = pressesIn();
  const press = presses.lands(1_000);
  presses.left();
  presses.told({ frame: MAIN, at: 1_000, said: SUBMIT });
  assert.equal(named(press), "untold");
});
