// What each system says of its low power mode, read from its own words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lowPowerIn } from "../../src/main/low-power.ts";

const pmset = (line: string) => `System-wide power settings:
Currently in use:
 standby              1
 womp                 1
${line}
 displaysleep         10 (display sleep prevented by powerd)
`;

void test("a Mac names its low power mode one way, or its three energy modes the other", () => {
  assert.equal(lowPowerIn("darwin", pmset(" lowpowermode         1")), true);
  assert.equal(lowPowerIn("darwin", pmset(" lowpowermode         0")), false);
  assert.equal(lowPowerIn("darwin", pmset(" powermode            1")), true);
  assert.equal(lowPowerIn("darwin", pmset(" powermode            0")), false);
  // 2 is the high power mode of the larger MacBook Pros.
  assert.equal(lowPowerIn("darwin", pmset(" powermode            2")), false);
  assert.equal(lowPowerIn("darwin", pmset(" powernap             1")), undefined);
});

void test("Linux names its platform profile, and an unknown one says nothing", () => {
  assert.equal(lowPowerIn("linux", "low-power\n"), true);
  assert.equal(lowPowerIn("linux", "balanced\n"), false);
  assert.equal(lowPowerIn("linux", "performance\n"), false);
  assert.equal(lowPowerIn("linux", "\n"), undefined);
});
