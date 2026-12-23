// Find on page over a real Chromium tab while the agent has it: each search and step gives its
// count, a search asked for during an act waits for the act, and none is a press of the person's.
//   bun apps/desktop/scripts/e2e.ts tab-find
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { findInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

void test("a search leaves the tab with the agent and waits for its act", LIMIT, async () => {
  const seen = await findInHost(freshFolder("tab-find"), forms.pageUrl("find-words"));
  assert.deepEqual(seen, {
    searches: [
      { at: 1, of: 3 },
      { at: 2, of: 3 },
      { at: 1, of: 3 },
      { at: 3, of: 3 },
      { at: 0, of: 0 },
      // The act left the keys in the field after the first match, so this one starts there.
      { at: 2, of: 3 },
      { at: 2, of: 3 },
      // It starts after the match in hand, and the next step comes round to the first.
      { at: 3, of: 3 },
      { at: 1, of: 3 },
    ],
    during: { focus: "name", found: 0 },
    between: { focus: "name", found: 0 },
    guard: { taken: 0, persons: false, mayPost: false },
    // The page keeps F alone, and loses the shortcut and its repeat while it is held.
    shortcut: { asked: 1, lost: [true, true, false] },
  });
});

void test("the app never came to the front while the tests ran", neverInFront);
