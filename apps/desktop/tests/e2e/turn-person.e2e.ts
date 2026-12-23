// The host checks Quit and takeover during startup before returning the three off-web refusals.
// Only the last refusal should stop the turn. In the first two cases the person already
// owns the tab when the refusal arrives (Question 77).
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneTriesInHost, turnInHost } from "./tab-host-run.ts";

// The bundle ID of Electron's own app, which runs tab-host.ts.
const neverInFront = watchFront("com.github.Electron");

void test(
  "Quit waits after a failed stop, Take control stops a starting fill and off-web refusals respect ownership",
  LIMIT,
  async () => {
    assert.deepEqual(await turnInHost(freshFolder("turn-person")), {
      stopped: ["tookControl", "none", "notPublic"],
      ended: [false, false, true],
    });
  },
);

void test(
  "a phone's Try again starts beside a turn at work only if the person has no part in the tab",
  LIMIT,
  async () => {
    const taken = { took: true, started: 0 };
    assert.deepEqual(await phoneTriesInHost(freshFolder("phone-tries")), {
      left: { took: false, started: 1 },
      key: taken,
      button: taken,
      bar: taken,
      signIn: { took: false, started: 0 },
    });
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
