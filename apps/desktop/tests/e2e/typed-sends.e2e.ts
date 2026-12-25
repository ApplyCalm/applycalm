// Forms that send something as text is typed in them, on a real Chromium tab: one that sends itself
// once it has every answer it requires waits for the person, and one that keeps each answer as it
// is typed goes on (ARCHITECTURE §4.4, layer 3).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { typedSendsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const HELD = { answer: { handoff: "button_needs_human", pagePosted: true }, held: 1 };
// What the page sent as the field was left waits, so the act after it was not taken, or not read.
const LEFT = { answer: { ...HELD.answer, kept: false }, held: 1 };
// The box asks for something else by then, or the tab is the person's.
const STAYS = { answer: { refused: "unknown_element" }, held: 0 };
const PERSONS = { answer: { refused: "persons_tab" }, held: 0 };
const NAME = "Mira Haddad";
const GOES = { answer: { acted: true }, held: 0 };

// An answer typed is kept once its field is left, before what comes next, unless it goes with more.
const ANSWERS = {
  tick: GOES,
  other: HELD,
  drawn: GOES,
  pick: GOES,
  press: GOES,
  all: LEFT,
  turns: HELD,
};

const BESIDES = ["Red", "Pink", "Green", "White", "Grey", "Black", "Gold"];
const LOOKED = "Look tray name ";
const LEAVES = { typed: GOES, byKey: HELD, stuck: true, byField: HELD };
const LEFT_FOR = {
  answers: ANSWERS,
  whole: { kept: GOES, climbs: HELD, whispers: HELD, only: LEFT },
  firsts: { chosen: GOES, fixed: GOES },
  steps: { step: GOES, file: GOES },
  changed: { renamed: STAYS, masked: GOES, taken: PERSONS, left: true },
  // One name says little of a form, which may be all it holds beside a choice or a short answer.
  // Nor does a page send the name alone with words no one can read (Black), or with none of it.
  besides: Object.fromEntries(BESIDES.map((kind) => [kind, LEFT])),
  since: { held: LEFT.answer, quiet: GOES.answer },
  yes: { look: { answer: { refused: "waits_for_yes" }, held: 0 }, focus: LOOKED, yes: GOES },
  list: { pick: GOES, tick: HELD },
  read: { answer: HELD, left: LEFT },
  // The same form as the one of `yes`, after a pick in a drawn list, which may show in no field.
  drew: LEFT,
};
const AGAIN = { left: HELD, old: { still: HELD, moving: LEFT } };

const TYPED = {
  name: GOES,
  last: HELD,
  more: HELD,
  saves: GOES,
  savesLast: GOES,
  street: GOES,
  checks: GOES,
  alone: HELD,
  drawn: HELD,
  misses: GOES,
  first: GOES,
  next: GOES,
  clears: GOES,
  shown: GOES,
  shownLast: HELD,
  aroundPart: HELD,
  inPart: HELD,
  ticks: GOES,
  leaves: LEAVES,
  opens: { typed: GOES, opened: GOES },
  off: HELD,
  several: HELD,
  short: GOES,
  looks: GOES,
  unmarked: GOES,
  unmarkedLast: GOES,
  works: { first: GOES, last: GOES },
};

// What reached the site of the answers left by an act of another kind. No whole form is among them.
const KEPT = [
  ["keepsTick", NAME],
  ["keepsTick", "on"],
  ["keepsDrawn", NAME],
  ["keepsDrawn", "on"],
  ["keepsPick", NAME],
  ["keepsPick", "Dusk shift"],
  ["keepsPress", NAME],
  ["keepsPress", "Yes"],
  ["turns", NAME],
  ["climbs", NAME],
  ["climbs", "on"],
  ["whispers", "Ali"],
  ["keepsChosen", NAME],
  ["keepsChosen", "on"],
  ["keepsFixed", NAME],
  ["keepsFixed", "on"],
  ["keepsStep", NAME],
  ["keepsFile", NAME],
  ["keepsFile", String.raw`C:\fakepath\cv.pdf`],
  ["keepsNames", NAME],
  ["keepsMask", NAME],
  ["keepsMask", "on"],
  ["keepsHand", NAME],
  ["keepsLook", NAME],
  ["keepsLook", "on"],
  ["keepsRead", NAME],
  // The answer pressed is kept alone, and the form sent as it was read stays held.
  ["keepsPress", "Yes"],
  ["offers", { asks: "options", name: "Ali" }],
] as const;

void test(
  "a form its page sends once the last required field is typed waits for the person",
  LIMIT,
  async () => {
    assert.deepEqual(
      await typedSendsInHost(freshFolder("typed-sends"), forms.pageUrl("typed-sends")),
      {
        ...TYPED,
        ...LEFT_FOR,
        again: AGAIN,
      },
    );
    const sent = forms.requests.filter(({ method }) => method !== "GET").map(({ path }) => path);
    assert.deepEqual(
      sent,
      [
        "saves",
        "saves",
        "checks",
        "misses",
        "clears",
        "ticks",
        "suggests",
        "short",
        "looks",
        "unmarked",
        "unmarked",
        "works",
        "works",
        ...KEPT.map(([path]) => path),
      ].map((path) => `/typed/${path}`),
    );
    assert.deepEqual(
      forms.typed.slice(-KEPT.length),
      KEPT.map(([path, value]) => ({
        path: `/typed/${path}`,
        words: JSON.stringify(typeof value === "string" ? { value } : value),
      })),
    );
  },
);
