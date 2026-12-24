// Which press a frame tells of, of those the app heard. A frame that could tell of any other would
// have the app take what one press landed on for what the person pressed next.
import assert from "node:assert/strict";
import { test } from "node:test";
import { landedOn, type Press, pressesIn } from "../src/press-said.ts";

const MAIN = { frame: 1, address: "http://127.0.0.1:8080/jobs/12" };
const INSIDE = { frame: 7, address: "http://board.example/form" };
const SHOWN = new Map([MAIN, INSIDE].map(({ frame, address }) => [frame, address] as const));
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
  const landed = landedOn(press, SHOWN);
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
    presses.told({ ...MAIN, at: 999.6, said: first });
    presses.told({ ...MAIN, at: 1_249.7, said: second });
    assert.deepEqual([named(one), named(two)], [first.pressed, second.pressed]);
  });

  void test(`${name} are both in doubt when a busy app heard them at once`, () => {
    const presses = pressesIn();
    const one = presses.lands(1_400);
    const two = presses.lands(1_402);
    presses.told({ ...MAIN, at: 1_000, said: first });
    presses.told({ ...MAIN, at: 1_250, said: second });
    assert.deepEqual([named(one), named(two)], ["doubt", "doubt"]);
  });

  void test(`${name} are both in doubt when a busy app heard the first as the second came`, () => {
    const presses = pressesIn();
    const one = presses.lands(1_210);
    const two = presses.lands(1_400);
    presses.told({ ...MAIN, at: 1_000, said: first });
    presses.told({ ...MAIN, at: 1_200, said: second });
    assert.deepEqual([named(one), named(two)], ["doubt", "doubt"]);
  });
}

void test("a double click a busy app heard late names the one button both clicks name", () => {
  const presses = pressesIn();
  const both = [presses.lands(1_400), presses.lands(1_402)];
  presses.told({ ...MAIN, at: 1_000, said: SUBMIT });
  presses.told({ ...MAIN, at: 1_120, said: SUBMIT });
  assert.deepEqual(both.map(named), ["Submit application", "Submit application"]);
});

for (const [name, second, ends] of [
  ["names its one button", SUBMIT, ["Submit application", "Submit application"]],
  ["on two buttons is in doubt", SAVE, ["doubt", "doubt"]],
] as const)
  void test(`a double click heard more than a moment late ${name}`, () => {
    const presses = pressesIn();
    const both = [presses.lands(1_060), presses.lands(1_180)];
    presses.told({ ...MAIN, at: 1_000, said: SUBMIT });
    presses.told({ ...MAIN, at: 1_120, said: second });
    assert.deepEqual(both.map(named), ends);
  });

void test("three presses heard late are in doubt when only two are told of", () => {
  const presses = pressesIn();
  const all = [1_100, 1_700, 2_100].map((at) => presses.lands(at));
  // The first may be of the first two and the second of the last two, so both fit the middle one.
  for (const at of [1_000, 1_600]) presses.told({ ...MAIN, at, said: SUBMIT });
  assert.deepEqual(all.map(named), ["doubt", "doubt", "doubt"]);
});

void test("a press in a frame with no reader never takes the button of the one before", () => {
  const presses = pressesIn();
  const both = [presses.lands(1_400), presses.lands(1_402)];
  presses.told({ ...MAIN, at: 1_000, said: SUBMIT });
  assert.deepEqual(both.map(named), ["doubt", "doubt"]);
});

void test("a page tells of nothing by a press the app did not hear", () => {
  const presses = pressesIn();
  const press = presses.lands(2_100);
  // The clock went back or on between, or a script of the page's process made it up.
  for (const at of [1_000, 2_200]) presses.told({ ...MAIN, at, said: SUBMIT });
  assert.equal(named(press), "untold");
});

void test("the app keeps no more than the last few presses in a page", () => {
  const presses = pressesIn();
  const [first, second] = Array.from({ length: 6 }, (_, nth) => presses.lands(nth * 2_000));
  assert.ok(first !== undefined && second !== undefined);
  presses.told({ ...MAIN, at: 0, said: SAVE });
  presses.told({ ...MAIN, at: 2_000, said: SUBMIT });
  assert.deepEqual([named(first), named(second)], ["untold", "Submit application"]);
});

for (const [name, second] of [
  ["the same button", SUBMIT],
  ["another button", SAVE],
] as const)
  void test(`two presses heard at once are in doubt when two frames tell of ${name}`, () => {
    const presses = pressesIn();
    const both = [presses.lands(1_400), presses.lands(1_402)];
    presses.told({ ...MAIN, at: 1_000, said: SUBMIT });
    presses.told({ ...INSIDE, at: 1_250, said: second });
    assert.deepEqual(both.map(named), ["doubt", "doubt"]);
  });

for (const [name, address, end] of [
  ["went to another site", "http://ads.example/form", "doubt"],
  ["went on in its site", "http://board.example/form/2", "Submit application"],
] as const)
  void test(`a frame that ${name} as the person pressed is ${end}`, () => {
    const presses = pressesIn();
    const press = presses.lands(1_000);
    presses.told({ frame: INSIDE.frame, address, at: 999, said: SUBMIT });
    assert.equal(named(press), end);
  });

void test("the app keeps a few readings of a press, and what else is told leaves it in doubt", () => {
  const presses = pressesIn();
  const press = presses.lands(1_000);
  const tells = [...Array.from({ length: 50 }, () => SUBMIT), SAVE];
  for (const each of tells) presses.told({ ...INSIDE, at: 999, said: each });
  assert.deepEqual([press.told.length, named(press)], [5, "doubt"]);
});

void test("the app keeps no press of a page that left for another", () => {
  const presses = pressesIn();
  const press = presses.lands(1_000);
  presses.left();
  presses.told({ ...MAIN, at: 1_000, said: SUBMIT });
  assert.equal(named(press), "untold");
});
