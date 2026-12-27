// Whether a turn's agent has a tab, so a box the tab's page opens is the agent's (ARCHITECTURE
// §4.3). A tab the person took, and a real turn, are in tests/e2e/tab-agent-has.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { Effect, type Fiber } from "effect";
import type { Driven } from "../../src/main/job-tools.ts";
import type { StoppedBy } from "../../src/main/job-turn-end.ts";
import { agentHas, agentTakes } from "../../src/main/tab-driver.ts";

type Turn = Fiber.Fiber<string, unknown>;

function noRuns() {
  return {
    working: new Map<number, Turn>(),
    driven: new Map<number, Driven>(),
    stoppedBy: new WeakMap<Turn, StoppedBy>(),
  };
}

void test("a turn's agent has its own application's tabs, from its task on, until it is told to stop", () => {
  const runs = noRuns();
  const [first, ofOther, ofWorking, ofNone, own] = [901, 902, 903, 904, 905];
  tabOwners.bindPrimary(first, 1);
  tabOwners.inheritChild(first, ofOther);
  tabOwners.bindPrimary(first, 2);
  tabOwners.inheritChild(first, ofWorking);
  tabOwners.bindSource(ofNone, 1);
  // The person opened this one themselves, so the turn never works there.
  tabOwners.inheritChild(first, own);
  tabOwners.markOwn(own);
  const seen = () => [first, ofOther, ofWorking, ofNone, own].map((id) => agentHas(id));
  const none = [false, false, false, false, false];
  const turn = Effect.runFork(Effect.never);
  try {
    assert.deepEqual(seen(), none, "no turn at work");
    // A tailoring or fit turn works with no tool on the tab, and so does a turn still starting.
    runs.working.set(2, turn);
    assert.deepEqual(seen(), none, "a turn with no tool on the tab");
    agentTakes(runs, 2);
    assert.deepEqual(seen(), [true, false, true, false, false], "a turn on the tab");
    // Another application's turn may start before this one is over.
    runs.stoppedBy.set(turn, "otherApplication");
    assert.deepEqual(seen(), none, "a turn told to stop");
  } finally {
    turn.interruptUnsafe();
    for (const id of [first, ofOther, ofWorking, ofNone, own]) tabOwners.forget(id);
  }
});
