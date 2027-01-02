// The stream of a tab's pictures that the phone companion will show (ARCHITECTURE §8), from the
// browser engine itself and for each way the app's window can be. The page shows a number in boxes,
// so each picture says when it was made. Its windows share one corner of the screen, so one test
// runs after another.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";
import { COVERED } from "./unseen.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const readRate = Schema.decodeUnknownSync(
  Schema.Struct({
    quick: Schema.StructWithRest(Schema.Struct({ rate: Schema.Number }), [
      Schema.Record(Schema.String, Schema.Unknown),
    ]),
    slow: Schema.Unknown,
    agent: Schema.Unknown,
  }),
);

for (const place of [
  "never-shown",
  "in-view",
  "put-away",
  "minimized",
  ...COVERED,
  "closed",
] as const)
  void test(
    `${place}: a tab streams its pictures, and the agent's reader comes and goes beside them`,
    LIMIT,
    async (t) => {
      const address = `${forms.pageUrl("greenhouse")}#${place}`;
      const seen = readRate(
        await phoneInHost(freshFolder(`stream-${place}`), address, "phone-stream"),
      );
      const { rate, ...quick } = seen.quick;
      t.diagnostic(`${place}: ${rate} pictures a second`);
      const without = place === "in-view" ? "visible" : "hidden";
      assert.deepEqual(
        { ...seen, quick },
        {
          quick: {
            // No picture is older than what was noted of the page for it.
            old: 0,
            // A page at rest gives none, and one when the viewer asks.
            more: 0,
            renewed: 1,
            inOrder: true,
            // How the page saw itself, and whether anything held its debugger.
            before: [without, false],
            during: ["visible", true],
          },
          // One picture waits for its viewer, and the next shows the page as it is by then.
          slow: { waiting: 1, newest: 12, all: 2 },
          // Before the agent's two turns, and during and after each.
          agent: { old: [0, 0, 0, 0, 0], reads: [true, true], after: [0, false, without] },
        },
      );
      assert.ok(rate >= 5, `${place} gave ${rate} pictures a second`);
    },
  );

void test(
  "a tap and text on the pictures of the stream reach the page, and a form in a frame",
  LIMIT,
  async () => {
    const seen = await phoneInHost(
      freshFolder("stream-taps"),
      forms.pageUrl("greenhouse"),
      "phone-stream-taps",
    );
    const reached = {
      tapped: "sent",
      // The picture from before a tap is an old one, and the viewer asks for another.
      again: "old-picture",
      later: "sent",
      typed: "sent",
      value: "Mira",
    };
    assert.deepEqual(seen, { own: reached, framed: reached, beside: reached });
  },
);

void test("no window took the focus", LIMIT, neverInFront);
