// Nothing the agent began goes on in a tab the person took: an act that waits for its field, a page
// still loading or a read (ARCHITECTURE §4.3, Next 62 and 103), on a real Chromium tab.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { takesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const EMPTY = { town: "", team: "None", hat: false };

void test("what the agent began changes nothing once the person takes the tab", LIMIT, async () => {
  const saw = await takesInHost(freshFolder("takes"), forms.pageUrl("takes"));
  const taken = { answer: { refused: "persons_tab" }, kept: EMPTY };
  const ended = { answer: "The turn has ended.", kept: EMPTY };
  const moved = { answer: "persons_tab", stays: true };
  assert.deepEqual(saw, {
    read: { read: false, hosts: 0, links: 0 },
    taken: [taken, taken, taken],
    pressed: [taken, taken, taken],
    held: [taken, taken, taken],
    ended: [ended, ended, ended],
    moved: [moved, moved],
    persons: ["/links", "/links"],
    // The box is theirs by then, so nothing is told of what became of the text.
    typed: { acted: true },
    framed: { read: { refused: "page_changed" }, next: "next" },
  });
});
