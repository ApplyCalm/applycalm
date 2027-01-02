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
  Schema.Struct({
    several: Schema.Unknown,
    noted: Schema.Unknown,
    asked: Schema.Unknown,
    crowd: Schema.Unknown,
  }),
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
        "div I can cook",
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

// Each box of the page with its name, what takes its press and its id, in the page's order.
const NOTED = [
  ["I agree to the house rules *", "span.turns I agree to the house rules", "star"],
  ["* أوافق على القواعد هذا الحقل مطلوب", "span.turns أوافق على القواعد", "arabic"],
  ["I can lift boxes Please tick this box", "span.turns I can lift boxes", "error"],
  ["I own safety shoes Tick this to go on", "span.turns I own safety shoes", "alert"],
  ["I can work alone At night only", "span.turns I can work alone", "told"],
  ["I have a badge (required)", "span.turns I have a badge", "bracket"],
  ["I live nearby *", "span.turns I live nearby", "before"],
  ["I speak to guests *", "span.turns I speak to guests", "deep"],
  ["I have keys (optional)", "span.turns I have keys", "keys"],
  ["I have a van (optional)", "span.turns I have a van", "van"],
  ["I have a licence Please tick the box", "span.turns I have a licence", "licence"],
  ["Monday Morning", "div.turns Monday", "monday"],
  ["Tuesday Evening", "div.turns Evening", "evenings"],
  // Words that take no press let it through to the row.
  ["I have a car *", "div.row I have a car *", "through"],
  ["(None of them) *", "span.turns (None of them)", "none"],
  ["(Any)", "span.turns (Any)", "any"],
  ["(Other)", "span.turns (Other)", "other"],
  // Two parts with words on one line, or one on no line that the page tells.
  ["I can come at once", "div.row I can come at once", "roomless"],
  ["Yes (recommended)", "span.turns Yes", "yes"],
  ["No (not today)", "span.turns No", "no"],
  // Of two lines level with the box the first one wins, and not the taller.
  ["Wednesday Night", "div.turns Wednesday", "lines"],
  ["I can start in May", "div.row I can start in May", "parts"],
] as const;

void test(
  "the press goes to the words where a star or a message stands beside them",
  LIMIT,
  async () => {
    const { noted } = await run;
    assert.deepEqual(noted, {
      ticks: Object.fromEntries(NOTED.map(([name]) => [name, ACTED])),
      pressed: NOTED.map(([, pressed]) => pressed),
      // What takes the press says that it sends in the first three, in the last of them by a part around it. Nothing tells which part of the
      // fourth is for the box, so the press stays on what holds both.
      unclear: {
        "(required) Submit application": NO_CHOICE,
        "(required) your details": NO_CHOICE,
        "(optional) by noon": NO_CHOICE,
        "Read the terms I agree": { refused: "answer_not_kept" },
      },
      pressedUnclear: ["div.row Read the terms I agree"],
      ticked: NOTED.map(([, , id]) => id),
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
