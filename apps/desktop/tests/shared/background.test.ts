import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  BackgroundChoice,
  type BackgroundRules,
  choiceOfRules,
  type PowerState,
  rulesOf,
  waitsNow,
} from "../../src/shared/background.ts";

const DAILY: BackgroundRules = { locked: true, lowPower: true, battery: false, checkDays: 1 };
/** What each profile holds back work on, of a computer that tells everything. */
const POWER: Readonly<Record<string, PowerState>> = {
  plugged: { locked: false, onBattery: false, lowPower: false, hot: false },
  locked: { locked: true, onBattery: false, lowPower: false, hot: false },
  saving: { locked: false, onBattery: false, lowPower: true, hot: false },
  battery: { locked: false, onBattery: true, lowPower: false, hot: false },
  hot: { locked: false, onBattery: false, lowPower: false, hot: true },
  offline: { locked: false, onBattery: false, lowPower: false, hot: false, offline: true },
};
const waitingOn = (rules: BackgroundRules) =>
  Object.entries(POWER).flatMap(([name, power]) => (waitsNow(rules, power) ? [name] : []));

void test("each profile waits where T3 Code's does, and Battery saver checks every third day", () => {
  assert.deepEqual(waitingOn(rulesOf("performance")), ["locked", "hot", "offline"]);
  assert.deepEqual(waitingOn(rulesOf("balanced")), ["locked", "saving", "hot", "offline"]);
  assert.deepEqual(waitingOn(rulesOf("battery-saver")), [
    "locked",
    "saving",
    "battery",
    "hot",
    "offline",
  ]);
  assert.deepEqual(
    (["performance", "balanced", "battery-saver"] as const).map((name) => rulesOf(name).checkDays),
    [1, 1, 3],
  );
});

void test("what the computer does not tell holds nothing back", () => {
  assert.equal(waitsNow(rulesOf("battery-saver"), {}), false);
  const partly = { locked: undefined, onBattery: undefined, lowPower: true, hot: undefined };
  assert.equal(waitsNow(rulesOf("battery-saver"), partly), true);
  assert.equal(waitsNow(rulesOf("performance"), partly), false);
});

void test("the person's own rules hold back what they say, but one too hot or offline always waits", () => {
  const never = { ...DAILY, locked: false, lowPower: false };
  assert.deepEqual(waitingOn(never), ["hot", "offline"]);
  assert.deepEqual(waitingOn({ ...never, battery: true }), ["battery", "hot", "offline"]);
});

void test("rules that match a profile are kept as that profile, and others as they are", () => {
  assert.equal(choiceOfRules(DAILY), "balanced");
  assert.equal(choiceOfRules({ ...DAILY, lowPower: false }), "performance");
  assert.equal(choiceOfRules({ ...DAILY, battery: true, checkDays: 3 }), "battery-saver");
  const own = { ...DAILY, checkDays: 7 } as const;
  assert.deepEqual(choiceOfRules(own), own);
  assert.deepEqual(rulesOf(own), own);
});

void test("a saved choice is a profile or a whole set of rules, and nothing else", () => {
  const accepted = Schema.is(BackgroundChoice);
  assert.equal(accepted("battery-saver"), true);
  assert.equal(accepted({ ...DAILY, checkDays: 0 }), true);
  assert.equal(accepted("turbo"), false);
  assert.equal(accepted({ ...DAILY, checkDays: 2 }), false);
  assert.equal(accepted({ locked: true }), false);
});
