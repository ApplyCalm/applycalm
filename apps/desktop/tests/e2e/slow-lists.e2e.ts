// Drawn lists that load their options from a site, on a real Chromium tab: the engine waits for
// them, and a refusal names what the list offers, since no read of the page shows a closed list's.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { slowListsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

void test(
  "a list that answers after 1.5 seconds is chosen in, and a miss names the options",
  LIMIT,
  async () => {
    const seen = await slowListsInHost(freshFolder("slow-lists"), forms.pageUrl("slow-lists"));
    assert.deepEqual(seen, {
      // A refusal invites a second try, so the refs of the read it came from still name their lists.
      oneRead: [
        { refused: "no_such_option", options: ["A friend", "A job board"], more: false },
        { acted: true },
        { acted: true },
      ],
      // Another document numbers its elements anew, so an old ref could name another field in it.
      framed: {
        kept: [{ acted: true }, { acted: true }],
        anotherDocument: [{ acted: true }, { refused: "unknown_element" }],
      },
      slowOpenList: { acted: true },
      slowHiddenList: { acted: true },
      // What the search found for the words typed.
      searched: {
        refused: "no_such_option",
        options: ["Dublin, Ireland", "Dublin, Ohio, United States"],
        more: false,
      },
      // What the list held before the words left nothing in it, without a name only the person
      // fills, one under such a name, one with an unseen character, or a blank one.
      filteredAway: {
        refused: "no_such_option",
        options: ["A friend", "A job board"],
        more: false,
      },
      filteredDown: {
        refused: "no_such_option",
        options: ["A friend", "A job board"],
        more: false,
      },
      closedWhenEmpty: { refused: "no_such_option", options: ["Cairo", "Lisbon"], more: false },
      slowKeptList: { acted: true },
      sameWordsAsAValue: { acted: true },
      slowUntypedList: { acted: true },
      long: {
        refused: "no_such_option",
        options: Array.from({ length: 50 }, (_, at) => `Country ${at + 1}`),
        more: true,
      },
      nothingFound: { refused: "no_such_option", options: [], more: false },
      values: [
        "Harbour College",
        "Dublin, Ireland",
        "A friend",
        "Country 2",
        "Oslo",
        "Georgia",
        "Two months",
      ],
    });
    assert.deepEqual(
      forms.requests.filter(({ submit }) => submit),
      [],
    );
  },
);
