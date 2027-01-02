// Boxes a page hides with no label and draws itself, a square and words beside each, on a real
// Chromium tab: the read shows each by its own words, and a tick presses what a person would. What
// does not show whose words are whose is left out.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { drawnBoxesInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const NO_CHOICE = { refused: "not_a_choice" };

const SHOWN = [
  'checkbox "Mondays"',
  'checkbox "Tuesdays" [checked]',
  'checkbox "Sundays" [disabled]',
  'radio "صباحا"',
  'radio "مساء"',
  'checkbox "Lifting"',
  'checkbox "Packing"',
  'checkbox "I read the site rules"',
  'checkbox "I read the safety plan"',
  'checkbox "Forklift"',
  'checkbox "Crane"',
  'checkbox "Keep my details"',
  'checkbox "Submit application"',
  'checkbox "now"',
  'checkbox "Early"',
  'checkbox "Late"',
  'checkbox "By post"',
  'checkbox "By phone"',
  'checkbox "✓ I can cook"',
  'checkbox "By bus"',
  'checkbox "By bike"',
  'checkbox "Keep my place"',
  'checkbox "at once"',
];

// The guard reads all that a block writes, as it does for a box on its own: words past a button, in
// a picture, from a style sheet, in a hidden part, on a button and with an unseen character in them.
const THEIRS = [
  "January",
  "February",
  ...["March", "April", "May", "June", "July", "August"].map((month) => `${month} first`),
  ...["one", "two", "three", "four", "five", "six"].map((which) => `Sheet ${which}`),
  ...["Bared", "Joined", "Captioned"].flatMap((how) => [`${how} one`, `${how} two`]),
]
  .map((name) => `radio "${name}"`)
  .concat('checkbox "March"', 'checkbox "April"');

const readSeen = Schema.decodeUnknownSync(
  Schema.Struct({ several: Schema.Unknown, asked: Schema.Unknown, crowd: Schema.Unknown }),
);
const readCrowd = Schema.decodeUnknownSync(
  Schema.Struct({
    ms: Schema.Number,
    list: Schema.Number,
    blocks: Schema.Number,
    own: Schema.Number,
  }),
);
const run = drawnBoxesInHost(freshFolder("drawn-boxes"), forms.pageUrl("drawn-boxes")).then(
  readSeen,
);

void test(
  "each of several boxes in one block has the words of its own part, and takes its tick",
  LIMIT,
  async () => {
    const { several } = await run;
    assert.deepEqual(several, {
      hidden: SHOWN,
      theirs: THEIRS,
      ticks: {
        Mondays: ACTED,
        مساء: ACTED,
        Packing: ACTED,
        "I read the safety plan": ACTED,
        Crane: ACTED,
        "Keep my details": ACTED,
        "Keep my place": ACTED,
        "✓ I can cook": ACTED,
        "By bus": ACTED,
      },
      off: ACTED,
      // The words of each alone, and never the link in them.
      pressed: [
        "span Mondays",
        "div مساء",
        "p.turns Packing",
        "span.turns I read the safety plan",
        "div.turns Crane",
        "div.turns Keep my details",
        "div.turns Keep my place",
        "div.row ✓ I can cook",
        "div.turns By bus",
        "span Tuesdays",
      ],
      refused: {
        Sundays: { refused: "answer_not_kept" },
        "Submit application": NO_CHOICE,
        now: NO_CHOICE,
        "By post": NO_CHOICE,
        "By phone": NO_CHOICE,
        "at once": NO_CHOICE,
      },
      none: [],
      ticked: ["mondays", "evening", "packing", "plan", "crane", "keeps", "cook", "bus", "place"],
      address: 1,
    });
  },
);

void test("a tick is judged by what its block says at that time", LIMIT, async () => {
  const { asked } = await run;
  assert.deepEqual(asked, { counted: ACTED, asked: { refused: "sensitive_field" } });
});

// A read of the long page takes about a second on a quiet Mac.
const MOST_MS = 20_000;

void test(
  "a long list is read whole, in time, and leaves the boxes on their own",
  LIMIT,
  async () => {
    const { ms, ...crowd } = readCrowd((await run).crowd);
    assert.deepEqual(crowd, { list: 150, blocks: 6, own: 3 });
    assert.ok(ms < MOST_MS, `${ms} ms`);
  },
);
