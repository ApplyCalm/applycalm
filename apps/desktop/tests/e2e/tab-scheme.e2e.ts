// The colour scheme a page of the tab is told to prefer (docs/t3/browser-panels.md, part 3), in a
// tab of tab-host.ts.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { schemeInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const Pair = Schema.Array(Schema.Unknown);
const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({
    before: Pair,
    whileRead: Pair,
    after: Pair,
    changes: Pair,
    base: Schema.Array(Schema.Number),
    reached: Schema.Boolean,
    held: Pair,
    sent: Pair,
  }),
);
// The run, started once for the tests below.
let ran: Promise<unknown> | undefined;
const run = () => (ran ??= schemeInHost(freshFolder("tab-scheme"), forms.pageUrl("employer")));

// Each reading is of the first tab's page, of its frame from another site, then of a tab it opened.
const ALL_DARK = [true, true, true];

void test(
  "a dark app's tabs tell their pages to prefer dark, and never light while the agent reads",
  LIMIT,
  async () => {
    const { base: _base, ...seen } = readSeen(await run());
    assert.deepEqual(seen, {
      before: ALL_DARK,
      whileRead: ALL_DARK,
      after: ALL_DARK,
      changes: [[], [], []],
      // The agent's read reached the frame, and the relay held the first tab and the opened one.
      reached: true,
      held: [true, true],
      // Playwright told each of the three a scheme, and each time it reached the tab empty.
      sent: [[""], [""], [""]],
    });
  },
);

void test("a page that sets no background is drawn on opaque white", LIMIT, async () => {
  // The window under the tab is near black, as a dark app's is. The pixel is blue, green, red, alpha.
  assert.deepEqual(readSeen(await run()).base, [255, 255, 255, 255]);
});

void test("the app never came to the front while the tests ran", neverInFront);
