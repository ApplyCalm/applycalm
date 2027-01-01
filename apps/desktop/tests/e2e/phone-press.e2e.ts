// What the browser engine does with the input of a phone it cannot be sure of (ARCHITECTURE §8 and
// §4.4): a page that draws nothing, one that hides what it heard, and a picture that is no longer
// what the tab shows. None of it lets a form leave. Every window here stays hidden.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { phoneInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(() => forms.close());

/** One answer for every input on an older picture, and what a tap on a new one gets. */
const all = (old: string, fresh: string) => ({
  tap: old,
  enter: old,
  text: old,
  scroll: old,
  fresh,
});
const UNTOUCHED = ["not-ready", 0];
/** Each round types four letters and takes the last one back. */
const FOUR_ROUNDS = { answers: ["sent"], value: "MirHadOmaNou" };
const TYPED = { tap: "sent", key: "sent", value: "Mira" };
// Text and a scroll have no place on the picture, so they go on while the page is the same one.
const PLACED = { tap: "old-picture", enter: "sent", text: "sent", scroll: "sent", fresh: "sent" };

void test(
  "a phone's input counts only when the page heard it, on the picture it shows",
  LIMIT,
  async () => {
    const seen = await phoneInHost(
      freshFolder("phone-press"),
      forms.pageUrl("person-sends"),
      "phone-press",
    );
    assert.deepEqual(seen, {
      unready: {
        untold: { gave: { answer: all("not-ready", "not-ready"), heard: 0 }, end: "held" },
        undrawn: { gave: { answer: "not-ready", heard: 0 }, end: "held" },
        unpainted: { gave: { answer: "unheard", heard: 0 }, end: "held" },
      },
      // The page heard these, but nothing can tell, so they count for nothing.
      swallowed: {
        tap: { gave: { answer: "unheard", heard: 1 }, end: "held" },
        key: { gave: { answer: "unheard", heard: 1 }, end: "held" },
      },
      old: {
        sized: PLACED,
        scrolled: PLACED,
        "moved in the page": { ...PLACED, enter: "old-picture" },
        "another page": all("old-picture", "sent"),
        "a page that failed": all("old-picture", "sent"),
      },
      frameMoved: { ...PLACED, enter: "old-picture" },
      otherTab: { bound: all("other-tab", "sent"), other: all("other-tab", "sent") },
      placed: {
        zoomed: "sent",
        active: "first_name",
        scrolled: "sent",
        again: "sent",
        stale: "old-picture",
        enter: "sent",
        moved: true,
      },
      asks: { gave: { counted: true, answer: "sent", during: "not-ready" }, end: "left" },
      keys: {
        answers: ["sent"],
        value: "xa4é-",
        dashes: 50,
        // A, B, 4, left, Backspace, right, up, X, down and Tab. A long text presses no key.
        codes: [65, 66, 52, 37, 8, 39, 38, 88, 40, 9],
        next: "last_name",
      },
      // Electron's key reaches a frame of the page's own site alone, and counts there.
      frames: {
        own: { ...TYPED, counted: true },
        nested: { ...TYPED, counted: false },
        smaller: { ...TYPED, counted: false },
      },
      // Nobody works out where a tap is in such a frame, so it gets none.
      turned: {
        none: ["sent", 1],
        "scaleX(-1)": UNTOUCHED,
        "scaleY(-1)": UNTOUCHED,
        "rotate(20deg)": UNTOUCHED,
        "rotate(180deg)": UNTOUCHED,
        "skewX(20deg)": UNTOUCHED,
        "perspective(400px) rotateY(30deg)": UNTOUCHED,
      },
    });
  },
);

void test("an input that a page moves on from, or hears late, sends nothing", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-late"),
    forms.pageUrl("person-sends"),
    "phone-late",
  );
  const CANCELLED = { counts: false, held: true };
  assert.deepEqual(seen, {
    // A space presses a button that has the focus, so no text presses one. The field that lost the
    // focus to it did not take the whole text.
    onButton: { first: { answer: "sent", sent: 0 }, later: { answer: "altered", sent: 0 } },
    movesOn: {
      tap: { answer: "old-picture", heard: 0 },
      enter: { answer: "old-picture", heard: 0 },
      text: { answer: "other-tab", stopped: true },
    },
    inFrame: {
      text: "sent",
      besideAgent: "agents-tab",
      persons: false,
      length: 41,
      undrawn: "not-ready",
      heard: 0,
    },
    inList: { scroll: "sent", tap: "old-picture", moved: [true, 0] },
    // The page took the key, so the phone must not send it again as one that went nowhere.
    slowKey: { answer: "unheard", seen: ["Mir", 1] },
    tabInText: ["Mira\tHaddad", "first_name"],
    closed: "none",
    // Nothing shows what such a tab draws, and it still draws on for each input.
    putAway: { page: FOUR_ROUNDS, frame: FOUR_ROUNDS },
    undrawnScroll: { answer: "not-ready", heard: 0 },
    meanwhile: {
      heard: { counts: true, held: false },
      unheard: CANCELLED,
      "Hand back": CANCELLED,
      "a step of the agent's": CANCELLED,
    },
    // Such a tap counts for nothing, also where another press came first, and the next one counts.
    toldLate: {
      once: [false, true],
      twice: [false, false, true],
      besideShift: [false, true],
      neverTold: true,
    },
    // What an input of the phone's changed is on no picture made before it.
    nextStep: { answers: ["sent", "old-picture"], sent: 0 },
    keyScrolls: { key: "sent", moved: [true, 0], tap: "old-picture" },
    // The page may not click once it is free, on whatever is there by then.
    slowTap: [
      ["unheard", 0],
      ["sent", 1],
    ],
    stolenFocus: {
      answers: ["sent", "tap-first", "tap-first", "sent"],
      values: ["Mira", "", "Mira"],
    },
  });
});

void test("an input on what moved since its picture was made goes nowhere", LIMIT, async () => {
  const seen = await phoneInHost(
    freshFolder("phone-stale"),
    forms.pageUrl("person-sends"),
    "phone-stale",
  );
  const OLD = { answer: "old-picture", sent: 0 };
  const REFUSED = { answer: "old-picture", counts: false, persons: false };
  assert.deepEqual(seen, {
    // A letter may be on its way as the frame takes the focus. The rest stay out.
    stolenMidText: { answer: "tap-first", few: true },
    tappedMovesOn: { answer: "tap-first", value: "" },
    list: "old-picture",
    otherList: "sent",
    // What it shows again is its start, whatever the engine still knows of it.
    listLeaves: { kept: [1, 0], tap: "old-picture" },
    frame: "old-picture",
    agent: OLD,
    window: OLD,
    handedBack: REFUSED,
    drivenSince: REFUSED,
  });
});

void test("no window took the focus", LIMIT, neverInFront);
