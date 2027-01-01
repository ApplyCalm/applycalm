// A press on the line in the list goes to the computer once, and the person hears when it did not
// go in. The test plays the computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LinePresses } from "../../src/jobs/line-presses.ts";
import {
  here,
  LIMIT,
  needs,
  paired,
  ROW,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { callsOf, callTo, refuse } from "../../../../packages/core/tests/phone-side/open-here.ts";

const move = { name: "moveInLine", input: { application: "8", before: "7" } } as const;
const start = { name: "startWaiting", input: "8" } as const;

void test("one press goes at a time, and nothing is said once the computer took it", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const line = new LinePresses(at.link);
    const over = line.press(move);
    assert.deepEqual(line.shown(), { sending: true, told: undefined });
    await line.press(start);
    const call = await callTo(guest, "moveInLine");
    assert.deepEqual(call.input, move.input);
    await guest.end.send({ type: "answer", id: call.id, done: true });
    await over;
    assert.deepEqual(line.shown(), { sending: false, told: undefined });
    assert.equal(callsOf(guest, "startWaiting").length, 0);
  }),
);

void test("Continue goes with no input, as from the computer's own button", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const over = new LinePresses(at.link).press({ name: "goOnWithLine" });
    const call = await callTo(guest, "goOnWithLine");
    assert.equal("input" in call, false);
    await guest.end.send({ type: "answer", id: call.id, done: true });
    await over;
  }),
);

void test("the person hears of a press the computer refused or had no room for", LIMIT, () =>
  here(async (at) => {
    const guest = await paired(at);
    const line = new LinePresses(at.link);
    const refused = line.press(move);
    await refuse(guest, await callTo(guest, "moveInLine"));
    await refused;
    assert.equal(line.shown().told, "notTaken");
    const full = line.press(start);
    assert.equal(line.shown().told, undefined);
    const { id } = await callTo(guest, "startWaiting");
    await guest.end.send({ type: "answer", id, done: true, value: false });
    await full;
    assert.equal(line.shown().told, "notTaken");
    line.heard();
    assert.equal(line.shown().told, undefined);
  }),
);

void test(
  "a press the connection took with it is told until the computer sends its list",
  LIMIT,
  () =>
    here(async (at) => {
      const guest = await paired(at);
      const line = new LinePresses(at.link);
      const lost = line.press(start);
      await callTo(guest, "startWaiting");
      at.link.back();
      await lost;
      assert.deepEqual(line.shown(), { sending: false, told: "lost" });
      at.link.front();
      const again = await at.computer.guest(2);
      await again.end.allow(at.computer.place);
      await again.end.send(needs(ROW));
      await until(() => line.shown().told === undefined);
    }),
);
