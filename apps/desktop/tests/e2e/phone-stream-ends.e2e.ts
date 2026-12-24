// The stream of a tab's pictures (ARCHITECTURE §8) as the page moves on, crashes, closes or opens a
// box, beside the tab's look, with two viewers, at its largest, and as the app quits.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());
const PAGE = forms.pageUrl("greenhouse");

const Large = Schema.Struct({
  bytes: Schema.Number,
  page: Schema.Array(Schema.Number),
  picture: Schema.Array(Schema.Number),
});
const readEnds = Schema.decodeUnknownSync(
  Schema.StructWithRest(Schema.Struct({ square: Large, wide: Large }), [
    Schema.Record(Schema.String, Schema.Unknown),
  ]),
);
// A message carries at most 4 MB, and the encrypted text of a picture is a third longer than it.
const MOST_BYTES = (4 * 1024 * 1024 * 3) / 4;

void test("a stream lasts as long as its tab and its viewers", LIMIT, async (t) => {
  const { square, wide, ...seen } = readEnds(
    await phoneInHost(freshFolder("stream-ends"), PAGE, "phone-stream-ends"),
  );
  assert.deepEqual(seen, {
    // From site to site, no picture is older than its mark, and the debugger is free after.
    moved: { old: 0, held: false },
    // Nor is one of a page whose script holds it up now and then.
    stalled: { old: 0, held: false },
    // Nor of a frame from another site, which draws in its own process.
    stalledFrame: { old: 0, apart: true },
    // A frame out of sight holds no picture up, and one that hangs holds none for good.
    besideFrame: { quick: [true, true], whileHung: true },
    // A viewer that comes as the tab opens a page and leaves it at once crashes no page.
    early: { crashed: 0, came: [1, 2, 3, 4, 5, 6] },
    // Pictures come again after each of two crashes.
    crashed: { came: [21, 22], held: false },
    // A tab that closes tells its viewer once, and gives nothing after.
    closed: [
      ["at once", 1, 0],
      ["moving", 1, 0],
      ["at rest", 1, 0],
    ],
    // Each viewer has its own pace, neither wakes the other, and the stream ends with the last.
    two: {
      slowGot: 1,
      more: [0, 0],
      oneLeft: true,
      goesOn: true,
      free: false,
      number: 1,
      held: false,
    },
    // The look and the More menu's picture work beside it. A look keeps the debugger after it, and a
    // stream keeps it after the look.
    look: { picture: true, after: [true, false, "hidden"], kept: [true, true], held: false },
    // A viewer that leaves under a box lets the debugger go once the box was answered.
    box: { underBox: true, held: false },
    // The tab hears of a frame from another site and the one in it, whoever holds the debugger.
    frames: {
      alone: ["iframe", "iframe"],
      reached: true,
      byAgent: ["iframe"],
      again: ["iframe", "iframe"],
      held: false,
    },
  });
  // The largest page keeps its own size, and its picture at most 1600 pixels each way.
  assert.deepEqual(
    [square.page, square.picture],
    [
      [1600, 1600],
      [1600, 1600],
    ],
  );
  assert.deepEqual(
    [wide.page, wide.picture],
    [
      [2400, 1200],
      [1600, 800],
    ],
  );
  for (const { bytes } of [square, wide]) {
    t.diagnostic(`the hardest page to shrink makes ${bytes} bytes`);
    assert.ok(bytes < MOST_BYTES, `a picture has ${bytes} bytes`);
  }
});

void test("a stream goes on while a form of its tab waits for Send it", LIMIT, async () => {
  const seen = await phoneInHost(freshFolder("stream-held"), PAGE, "phone-stream-held");
  // Also beside the agent's reader, and for a phone that comes while the form waits.
  assert.deepEqual(seen, { own: { came: 5, old: 0 }, beside: { came: 5, old: 0 } });
});

void test("the app quits with a stream at work", LIMIT, async () => {
  assert.equal(await phoneInHost(freshFolder("stream-quits"), PAGE, "phone-stream-quits"), true);
});
