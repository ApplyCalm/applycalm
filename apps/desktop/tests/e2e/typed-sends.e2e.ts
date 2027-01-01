// Forms that send something as text is typed in them, on a real Chromium tab: one that sends itself
// once it has every answer it requires waits for the person, and one that keeps each answer as it
// is typed goes on (ARCHITECTURE §4.4, layer 3).
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { typedSendsInHost } from "./tab-host-run.ts";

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
  slide: GOES,
  all: LEFT,
  turns: HELD,
};

const BESIDES = ["Red", "Pink", "Green", "White", "Grey", "Black", "Gold"];
const LOOKED = "Look tray name ";
const LEAVES = {
  typed: GOES,
  byKey: HELD,
  stuck: true,
  byField: HELD,
  shut: LEFT,
  shutAlone: { answer: { refused: "read_only" }, held: 0 },
};
const LEFT_FOR_OTHERS = {
  answers: ANSWERS,
  whole: { kept: GOES, climbs: HELD, whispers: HELD, only: LEFT },
  firsts: { chosen: GOES, fixed: GOES },
  steps: { step: GOES, file: GOES },
  changed: { renamed: STAYS, masked: GOES, taken: PERSONS, left: true },
  read: { answer: HELD, left: LEFT },
};
const LEFT_BESIDE = {
  // One name says little of a form, which may be all it holds beside a choice or a short answer.
  // Nor does a page send the name alone with words no one can read (Black), or with none of it.
  besides: Object.fromEntries(BESIDES.map((kind) => [kind, LEFT])),
  since: { held: LEFT.answer, quiet: GOES.answer },
  yes: { look: { answer: { refused: "waits_for_yes" }, held: 0 }, focus: LOOKED, yes: GOES },
  list: { pick: GOES, tick: HELD },
  // The same form as the one of `yes`, after a pick in a drawn list, which may show in no field.
  drew: LEFT,
};
const AGAIN = { left: HELD, old: { still: HELD, moving: LEFT } };

const TYPED = {
  outside: 0,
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
  // Its address was stopped as the form before it was left, and is never taken for a save again.
  unmarkedLast: HELD,
  works: { first: GOES, last: GOES },
};

// Forms that mark no field as required.
const UNMARKED = {
  // This one sends itself only once its last field has an answer.
  settles: GOES,
  settlesLast: HELD,
  // Another form of the page is whole as this one saves for the first time, so nothing tells its save
  // of all its answers from the form sent.
  saves: GOES,
  savesLast: HELD,
  // The site filled it, so nothing tells its saves from the form sent, and each waits.
  filled: HELD,
  // A search asks nothing of the person, and one field alone may be all that a page looks up.
  finds: GOES,
  looksUp: GOES,
  // A box drawn by its label alone is asked, so without its tick the form is not whole.
  draws: GOES,
  // A street that goes alone is looked up, however the fields beside it are answered. With a second
  // field it is the form.
  seeks: GOES,
  seeksAgain: GOES,
  seeksList: HELD,
  seeksTick: HELD,
  seeksDay: HELD,
};

// What reached the site of the answers left by an act of another kind. No whole form is among them.
const KEPT_FOR_OTHERS = [
  ["keepsTick", NAME],
  ["keepsTick", "on"],
  ["keepsDrawn", NAME],
  ["keepsDrawn", "on"],
  ["keepsPick", NAME],
  ["keepsPick", "Dusk shift"],
  ["keepsPress", NAME],
  ["keepsPress", "Yes"],
  ["keepsSlide", NAME],
  ["keepsSlide", "8"],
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
  ["keepsRead", NAME],
  // The answer pressed is kept alone, and the form sent as it was read stays held.
  ["keepsPress", "Yes"],
] as const;
const KEPT_BESIDE = [
  ["keepsLook", NAME],
  ["keepsLook", "on"],
  ["offers", { asks: "options", name: "Ali" }],
] as const;

type Kept = readonly (readonly [path: string, value: string | object])[];

/** Runs a part on a form server of its own, and gives what it saw and what the site got. */
async function typedOn(t: TestContext, run: Parameters<typeof typedSendsInHost>[2]) {
  const forms = await startFormServer();
  t.after(() => forms.close());
  const saw = await typedSendsInHost(freshFolder(run), forms.pageUrl("typed-sends"), run);
  const sent = forms.requests.filter(({ method }) => method !== "GET").map(({ path }) => path);
  return { saw, sent, typed: forms.typed };
}

const pathsOf = (names: readonly string[]) => names.map((name) => `/typed/${name}`);

/** Checks that the site got the answers of `kept` alone, each with its words. */
function gotOnly({ sent, typed }: Awaited<ReturnType<typeof typedOn>>, kept: Kept): void {
  assert.deepEqual(sent, pathsOf(kept.map(([path]) => path)));
  assert.deepEqual(
    typed,
    kept.map(([path, value]) => ({
      path: `/typed/${path}`,
      words: JSON.stringify(typeof value === "string" ? { value } : value),
    })),
  );
}

void test(
  "a form its page sends once the last required field is typed waits for the person",
  LIMIT,
  async (t) => {
    const { saw, sent } = await typedOn(t, "typed-sends");
    assert.deepEqual(saw, { ...TYPED, again: AGAIN });
    assert.deepEqual(
      sent,
      pathsOf([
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
        "works",
        "works",
      ]),
    );
  },
);

void test(
  "a form that marks nothing waits once every field it asks has an answer, and a look at one answer goes",
  LIMIT,
  async (t) => {
    const { saw, sent } = await typedOn(t, "typed-unmarked");
    assert.deepEqual(saw, UNMARKED);
    assert.deepEqual(
      sent,
      pathsOf(["unmarked", "draws", "finds", "looksUp", "seeksGarden", "seeksGarden"]),
    );
  },
);

void test(
  "an answer typed is kept as its field is left for another act, and no whole form goes",
  LIMIT,
  async (t) => {
    const got = await typedOn(t, "typed-leaves");
    assert.deepEqual(got.saw, LEFT_FOR_OTHERS);
    gotOnly(got, KEPT_FOR_OTHERS);
  },
);

void test(
  "an answer that may be all a form holds waits for the person as its field is left",
  LIMIT,
  async (t) => {
    const got = await typedOn(t, "typed-besides");
    assert.deepEqual(got.saw, LEFT_BESIDE);
    gotOnly(got, KEPT_BESIDE);
  },
);
