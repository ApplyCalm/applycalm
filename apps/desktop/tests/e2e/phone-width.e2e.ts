// The width of a tab while the person's phone holds it (ARCHITECTURE §8): the page shows as wide as
// the phone's screen, gets its own size back, and never loads again. Its window stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

/** The page at this size, with what the person typed still there. */
const at = (width: number, height: number) => [width, height, "Mira صباح 大阪", true];
const PANE = at(520, 420);

void test("a tab takes the phone's width and gives the computer's back", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-width"),
    forms.pageUrl("greenhouse"),
    "phone-width",
  );
  assert.deepEqual(seen, {
    before: PANE,
    // The pane is lower than the phone.
    held: at(390, 420),
    putAway: at(390, 700),
    wider: at(600, 500),
    backAway: PANE,
    placed: PANE,
    zoomed: at(360, 300),
    back: PANE,
    others: PANE,
  });
});

void test("no window took the focus", LIMIT, () => {
  neverInFront();
});
