// A read or a move of the agent's refused off the public web as the tab goes to the person, in a
// tab of tab-host.ts that tab-turn.ts drives: the turn the person took ends as they took it, and
// a turn whose agent handed the tab over is left to end as its handoff does, and the agent of
// either hears that the tab is the person's, not that its turn ended (Question 77, council of
// off-web-ends).
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { turnInHost } from "./tab-host-run.ts";

// The bundle ID of Electron's own app, which runs tab-host.ts.
const neverInFront = watchFront("com.github.Electron");

void test(
  "taking control stops a fill during startup or a failed lookup and an off-web refusal respects ownership",
  LIMIT,
  async () => {
    assert.deepEqual(await turnInHost(freshFolder("turn-person")), {
      stopped: ["tookControl", "none", "notPublic"],
      ended: [false, false, true],
    });
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
