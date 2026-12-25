import assert from "node:assert/strict";
import { test } from "node:test";
import { type Computer, powerOf } from "../../src/main/power-state.ts";

const IDLE: Computer = {
  lowPower: async () => false,
  locked: () => false,
  onBattery: () => false,
  heat: () => "nominal",
  online: () => true,
};

void test("a screen that locks while low power mode is read counts as locked", async () => {
  let locked = false;
  const { promise: lowPower, resolve: told } = Promise.withResolvers<boolean>();
  const power = powerOf({ ...IDLE, lowPower: () => lowPower, locked: () => locked });
  locked = true;
  told(false);
  assert.equal((await power).locked, true);
});

void test("a Mac is too hot from serious on, and a computer with no network is offline", async () => {
  const hot = async (heat: string) => (await powerOf({ ...IDLE, heat: () => heat })).hot;
  assert.deepEqual(
    await Promise.all(["unknown", "nominal", "fair", "serious", "critical"].map(hot)),
    [false, false, false, true, true],
  );
  assert.equal((await powerOf(IDLE)).offline, false);
  assert.equal((await powerOf({ ...IDLE, online: () => false })).offline, true);
});
