// How often the app's window comes back by itself before the app asks the person (ARCHITECTURE §9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { recoveryTries } from "../../src/main/recovery-tries.ts";

void test("a window comes back three times in a minute, and then waits for the person", () => {
  let now = 0;
  const tries = recoveryTries(() => now);
  for (const at of [0, 20_000, 40_000]) {
    now = at;
    assert.equal(tries.take(), true);
  }
  now = 59_999;
  assert.equal(tries.take(), false);
  // The first try is a minute old, so one is free again, and a refused one took none.
  now = 60_000;
  assert.equal(tries.take(), true);
  assert.equal(tries.take(), false);
});

void test("the person's choice to open the window again starts the count anew", () => {
  const tries = recoveryTries(() => 0);
  assert.deepEqual(
    [tries.take(), tries.take(), tries.take(), tries.take()],
    [true, true, true, false],
  );
  tries.forget();
  assert.equal(tries.take(), true);
});
