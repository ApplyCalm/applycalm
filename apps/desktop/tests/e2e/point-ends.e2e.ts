// A pointing that ends, or is cut off, leaves nothing behind in a hidden tab: the agent acts by its
// last read as before, the page holds nothing for the app, and nothing stays drawn over it.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { pointEndsInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

void test("a pointing leaves nothing behind, however it ends", LIMIT, async () => {
  const result = await pointEndsInHost(freshFolder("point-ends"), forms.pageUrl("point-at"));
  assert.deepEqual(result, {
    reads: {
      late: { refused: "read_timed_out" },
      afterLate: true,
      hung: { refused: "read_timed_out" },
      afterHung: true,
      stopped: { refused: "page_changed" },
      atOnce: true,
      afterStop: true,
      // The agent reads again before it acts on a frame that shows another form since, and keeps
      // what it read of the page around it.
      beforeAnew: { page: true, frames: 1 },
      afterAnew: { page: true, frames: 0 },
    },
    held: [0, 0],
    drawn: 0,
    pictures: { pointing: true, kept: 0, back: true },
    rose: { refused: ["Error: no such command"], detached: [] },
  });
});

void test("the app never came to the front while the tests ran", neverInFront);
