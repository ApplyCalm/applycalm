import assert from "node:assert/strict";
import { test } from "node:test";
import { Landing, LANDED_MS } from "../../src/parts/landing.ts";
import { TestClock } from "../../../../packages/core/tests/phone-side/test-clock.ts";

void test("nothing takes a press for a while after a sheet came, changed or closed", () => {
  const clock = new TestClock();
  const landing = new Landing(clock);
  assert.equal(landing.holds(), false);
  landing.landed();
  assert.equal(landing.holds(), true);
  assert.deepEqual(
    clock.waiting.map(({ ms }) => ms),
    [LANDED_MS],
  );
  clock.pass();
  assert.equal(landing.holds(), false);
});

void test("a sheet that changes as it lands starts the while again", () => {
  const clock = new TestClock();
  const landing = new Landing(clock);
  landing.landed();
  const [first] = clock.waiting;
  landing.landed();
  assert.equal(clock.waiting.length, 1);
  assert.notEqual(clock.waiting[0], first);
  clock.pass();
  assert.equal(landing.holds(), false);
  landing.landed();
  assert.equal(landing.holds(), true);
});
