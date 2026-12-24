// A phone that leaves, or a page that moves on, while an input is on its way (ARCHITECTURE §8). What
// the page did not get yet goes nowhere, and the next phone starts anew. Every window stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

const NOTHING = ["no-control", 0];
/** What the first phone typed is all the frame got, until the next one tapped there itself. */
const ANEW = { tapped: "sent", own: "sent", text: "tapFirst", value: "Mira", again: "sent" };
const OLD = ["oldPicture", false];
const OPENS = ["sent", true];

void test("nothing more of a phone that left goes in", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-gone"),
    forms.pageUrl("person-sends"),
    "phone-gone",
  );
  assert.deepEqual(seen, {
    drawing: { tap: NOTHING, key: NOTHING, letters: NOTHING, atOnce: NOTHING },
    // The person pressed it before the phone left, so it goes on.
    afterEnter: { gave: "sent", end: "left" },
    midText: { became: "noControl", stopped: true },
    nextPhone: ANEW,
    handedBack: ANEW,
    // The agent goes on, as nobody would have the tab.
    takesNothing: ["noControl", 0],
    onList: { enter: OPENS, moved: OLD, movesMeanwhile: OLD, arrow: OPENS, otherPage: OLD },
  });
});

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
