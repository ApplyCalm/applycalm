// The app forgets what the agent last read of a page as its turn ends. It then knows only which
// fields the person fills, with their names and shown answers, until the page goes (Next 939).
// tab-host.ts runs real turns with a scripted agent on a hidden tab.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { forgetReadInHost } from "./tab-host-run.ts";

// The bundle ID of Electron's own app, which runs tab-host.ts.
const neverInFront = watchFront("com.github.Electron");

void test(
  "a read is forgotten as its turn ends, and the person's fields too as the tab closes. The turn after Hand back reads for itself, and Send it still sends a held form",
  LIMIT,
  async () => {
    assert.equal(await forgetReadInHost(freshFolder("forget-read")), "forgotten");
  },
);

void test("the host never came to the front while the tests ran", neverInFront);
