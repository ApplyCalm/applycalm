// A page the person zoomed on the computer, from their phone (ARCHITECTURE §8): the picture says its
// size in the page's own pixels, so what the phone taps or scrolls is what the picture shows there.
// Every window here stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

/** What a phone does on a page of this size, whatever its zoom. */
const uses = (height: number) => ({
  tap: "sent",
  hit: ["target"],
  size: [390, height],
  scroll: "sent",
  scrolled: ["list", 100],
});

void test("a tap and a scroll reach what the picture shows at any zoom", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-zoom"),
    forms.pageUrl("phone-lists"),
    "phone-zoom",
  );
  assert.deepEqual(seen, {
    // The pane holds fewer of a larger page's pixels, and more of a smaller one's.
    in: { uses: uses(336), held: [416, 336] },
    out: { uses: uses(400), held: [650, 525] },
  });
});

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
