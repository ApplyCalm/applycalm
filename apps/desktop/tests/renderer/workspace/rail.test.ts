// What the turn rail marks in a feed, where each mark lies on the rail, and which mark a press, a
// scroll and a step go to (T3 Code's timelineMinimapItems.ts and MessagesTimeline.logic.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import {
  currentOf,
  keyTo,
  lit,
  markAt,
  marksOf,
  stepsFrom,
  stripCount,
  stripOf,
  stripsOf,
  topPercent,
} from "../../../src/renderer/workspace/rail.ts";

const at = new Date("2026-03-02T09:00:00Z");
const said = (en: string): FeedItem => ({
  kind: "agent",
  at,
  text: { en, ar: en },
});
const run: FeedItem = { kind: "run", at, seconds: 4, steps: [] };
const agent = (model: string) => ({
  name: null,
  model,
  effort: null,
  serviceTier: null,
});
const question: FeedItem = {
  kind: "question",
  at,
  question: "Do you need a visa?",
  draft: "No",
  saved: false,
};

void test("a mark stands for each message of the person and each card that asks them", () => {
  const feed: FeedItem[] = [
    { kind: "person", at, text: "https://jobs.example/1" },
    run,
    { kind: "site", at, address: "https://careers.example" },
    run,
    said("I found two CVs"),
    { kind: "tookOver", at, from: agent("a"), to: agent("b") },
    question,
    { kind: "download", at, file: "form.pdf", kept: true },
    { kind: "ended", at, reason: "stopped" },
    { kind: "closed", at },
    {
      kind: "ready",
      at,
      filled: 3,
      fromProfile: 2,
      fromSaved: 1,
      answered: 0,
      file: { name: "cv.pdf", whose: "madePdf" },
    },
  ];
  assert.deepEqual(
    marksOf(feed).map(({ index, item }) => [index, item.kind]),
    [
      [0, "person"],
      [2, "site"],
      [6, "question"],
      [10, "ready"],
    ],
  );
});

void test("a mark carries its own words and the agent's last words before the next mark", () => {
  const feed: FeedItem[] = [
    { kind: "person", at, text: "Apply at Kestrel Maps" },
    said("Looking"),
    run,
    said("I found the posting"),
    question,
    { kind: "site", at, address: "https://careers.example" },
    said("Thanks"),
  ];
  const [person, asked, site] = marksOf(feed);
  assert.equal(person?.words, "Apply at Kestrel Maps");
  assert.equal(person?.reply?.en, "I found the posting");
  assert.equal(asked?.words, "Do you need a visa?");
  assert.equal(asked?.reply, undefined);
  assert.equal(site?.words, "https://careers.example");
  assert.equal(site?.reply?.en, "Thanks");
});

void test("a card with no words of its own carries none", () => {
  const feed: FeedItem[] = [
    { kind: "provider", at, provider: "Example AI" },
    { kind: "held", at, site: "careers.example", form: "f1" },
    { kind: "pack", at, file: "cv.pdf", answers: [], note: "" },
    {
      kind: "emailDraft",
      at,
      to: "jobs@careers.example",
      subject: "Map editor",
      body: "",
      file: "",
    },
  ];
  assert.deepEqual(
    marksOf(feed).map(({ item, words }) => [item.kind, words]),
    [
      ["provider", undefined],
      ["held", undefined],
      ["pack", undefined],
      ["emailDraft", "Map editor"],
    ],
  );
});

void test("a mark's place on the rail runs from its top to its foot", () => {
  assert.equal(topPercent(0, 5), 0);
  assert.equal(topPercent(2, 5), 50);
  assert.equal(topPercent(4, 5), 100);
  assert.equal(topPercent(9, 5), 100);
  assert.equal(topPercent(0, 1), 0);
});

void test("a rail too short for every mark shares a strip between neighbours", () => {
  // Strips stay 5 px apart or more, so 40 px of rail holds 9.
  assert.equal(stripCount(4, 40), 4);
  assert.equal(stripCount(30, 40), 9);
  assert.equal(stripCount(30, 2), 2);
  // A rail not measured yet draws a strip for each mark.
  assert.equal(stripCount(30, 0), 30);
  assert.equal(stripOf(3, 4, 4), 3);
  assert.equal(stripOf(0, 30, 9), 0);
  assert.equal(stripOf(29, 30, 9), 8);
  assert.equal(stripOf(15, 30, 9), 4);
});

void test("a shared strip stands for its first entry, and is lit when any of its marks is", () => {
  const feed: FeedItem[] = Array.from({ length: 6 }, () => question);
  const marks = marksOf(feed);
  assert.deepEqual(
    stripsOf(marks, [false, false, false, true, false, false], 6).map((strip) => strip.lit),
    [false, false, false, true, false, false],
  );
  // Three strips for six marks: marks 0 and 1, then 2 and 3, then 4 and 5.
  assert.deepEqual(stripsOf(marks, [false, false, false, true, false, false], 3), [
    { entry: 0, lit: false },
    { entry: 2, lit: true },
    { entry: 4, lit: false },
  ]);
  // The strip's first mark lights it too, and it still stands for that mark's entry.
  assert.deepEqual(stripsOf(marks, [true, false, false, false, false, true], 3), [
    { entry: 0, lit: true },
    { entry: 2, lit: false },
    { entry: 4, lit: true },
  ]);
});

void test("the agent's words before the first mark belong to no mark, and an empty feed has none", () => {
  const feed: FeedItem[] = [said("I opened the posting you saved"), run, question, said("Thanks")];
  const [asked, ...others] = marksOf(feed);
  assert.deepEqual(others, []);
  assert.equal(asked?.index, 2);
  assert.equal(asked?.reply?.en, "Thanks");
  assert.deepEqual(marksOf([]), []);
  assert.deepEqual(marksOf([said("Looking"), run]), []);
});

void test("Previous turn and Next turn step from the mark in hand", () => {
  assert.deepEqual(stepsFrom({ current: 2, atEnd: false }, 5), { before: 1, after: 3 });
  assert.deepEqual(stepsFrom({ current: 0, atEnd: false }, 5), { before: undefined, after: 1 });
  assert.deepEqual(stepsFrom({ current: 4, atEnd: false }, 5), { before: 3, after: undefined });
  // At the feed's end nothing comes next, whichever mark is in hand.
  assert.deepEqual(stepsFrom({ current: 3, atEnd: true }, 5), { before: 2, after: undefined });
  // Every mark lies under the view, so the first one comes next.
  assert.deepEqual(stepsFrom({ current: undefined, atEnd: false }, 5), {
    before: undefined,
    after: 0,
  });
  assert.deepEqual(stepsFrom({ current: undefined, atEnd: true }, 5), {
    before: undefined,
    after: undefined,
  });
  assert.deepEqual(stepsFrom({ current: undefined, atEnd: false }, 0), {
    before: undefined,
    after: undefined,
  });
});

void test("the arrows, Home and End move the mark in hand, and stop at the rail's ends", () => {
  assert.equal(keyTo("ArrowDown", 1, 4), 2);
  assert.equal(keyTo("ArrowDown", 4, 4), 4);
  assert.equal(keyTo("ArrowUp", 1, 4), 0);
  assert.equal(keyTo("ArrowUp", 0, 4), 0);
  assert.equal(keyTo("Home", 3, 4), 0);
  assert.equal(keyTo("End", 1, 4), 4);
  assert.equal(keyTo("Enter", 1, 4), undefined);
  assert.equal(keyTo("a", 1, 4), undefined);
});

void test("the pointer picks the mark nearest its height on the rail", () => {
  const rail = { top: 100, height: 80 };
  assert.equal(markAt(100, rail, 5), 0);
  assert.equal(markAt(140, rail, 5), 2);
  assert.equal(markAt(180, rail, 5), 4);
  assert.equal(markAt(20, rail, 5), 0);
  assert.equal(markAt(900, rail, 5), 4);
  assert.equal(markAt(149, rail, 5), 2);
  assert.equal(markAt(151, rail, 5), 3);
  assert.equal(markAt(140, rail, 1), 0);
  assert.equal(markAt(140, rail, 0), undefined);
  assert.equal(markAt(140, { top: 100, height: 0 }, 5), undefined);
});

void test("a mark is lit while any part of its turn is in view", () => {
  const view = { top: 200, bottom: 600 };
  // A turn runs from its mark's entry to the next mark's entry.
  assert.deepEqual(lit([0, 300, 900], view), [true, true, false]);
  assert.deepEqual(lit([0, 150, 180], view), [false, false, true]);
  assert.deepEqual(lit([650, 700], view), [false, false]);
  assert.deepEqual(lit([0, 200], view), [false, true]);
  assert.deepEqual(lit([600, 700], view), [false, false]);
  assert.deepEqual(lit([], view), []);
});

const entries = (...spans: readonly (readonly [number, number])[]) =>
  spans.map(([top, bottom]) => ({ top, bottom }));

void test("the mark in hand is the first one in view, or else the turn being read", () => {
  const view = { top: 200, bottom: 600 };
  assert.equal(currentOf(entries([0, 100], [300, 400], [900, 950]), view), 1);
  // An entry the view's top cuts is still in view.
  assert.equal(currentOf(entries([0, 100], [100, 250], [900, 950]), view), 1);
  assert.equal(currentOf(entries([0, 200], [210, 250]), view), 1);
  // The next mark lies under the view, so the turn being read is the one before it.
  assert.equal(currentOf(entries([0, 100], [120, 180], [900, 950]), view), 1);
  assert.equal(currentOf(entries([700, 800], [900, 950]), view), undefined);
  assert.equal(currentOf(entries([0, 50], [100, 150], [150, 190]), view), 2);
  assert.equal(currentOf([], view), undefined);
});
