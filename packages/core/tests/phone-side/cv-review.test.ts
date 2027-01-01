// What the person keeps, comments on and sends of a CV's changes, by the rules of the desktop's card.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  approval,
  changesUnder,
  commenting,
  commentsIn,
  commentsPress,
  type CvChanges,
  isKept,
  keeping,
  NEW_REVIEW,
  ownGoes,
  sameProposal,
  sending,
  sendsSame,
  switchesPress,
} from "../../src/phone-side/cv-review.ts";

const line = (index: number, text = "Ran the shop.") => ({ text, change: { index, sources: [] } });
const original = { name: "cv.pdf", goes: true, hasText: true };
const CHANGES: CvChanges = {
  revision: "a",
  language: "en",
  // The second change moves a line, so it shows twice.
  sections: [
    { heading: "Summary", lines: [line(0)] },
    { heading: "Experience", lines: [line(1), line(2), line(1)] },
  ],
  off: [],
  original,
};
const inputOf = (review = NEW_REVIEW, changes = CHANGES) => approval("7", changes, review).input;

void test("every change is kept until the person turns it off, and the PDF goes with those kept", () => {
  assert.deepEqual(inputOf(), { application: "7", revision: "a", kept: [0, 1, 2], own: false });
  const review = keeping(keeping(NEW_REVIEW, 1, false), 0, false);
  assert.deepEqual([inputOf(review).kept, inputOf(review).own], [[2], false]);
  assert.deepEqual(inputOf(keeping(review, 1, true)).kept, [1, 2]);
});

void test("the person's own file goes once no change is kept, unless they pick the PDF", () => {
  const off = [0, 1, 2].reduce((review, index) => keeping(review, index, false), NEW_REVIEW);
  assert.equal(ownGoes(CHANGES, off), true);
  assert.equal(ownGoes({ ...CHANGES, original: { ...original, goes: false } }, off), false);
  assert.equal(ownGoes(CHANGES, sending(CHANGES, off, false)), false);
  const { original: _none, ...without } = CHANGES;
  assert.equal(ownGoes(without, { ...off, own: true }), false);
});

void test("picking the own file turns every change off, and picking the PDF brings them back", () => {
  const one = keeping(NEW_REVIEW, 1, false);
  const own = sending(CHANGES, one, true);
  assert.deepEqual([inputOf(own).kept, inputOf(own).own], [[], true]);
  assert.deepEqual(inputOf(sending(CHANGES, own, true)), inputOf(own));
  const back = sending(CHANGES, own, false);
  assert.deepEqual([inputOf(back).kept, inputOf(back).own], [[0, 2], false]);
  // A change turned on after that sends the PDF, and there is no way back from it.
  const kept = keeping(own, 2, true);
  assert.deepEqual([inputOf(kept).kept, inputOf(kept).own], [[2], false]);
  assert.deepEqual(inputOf(sending(CHANGES, kept, false)).kept, [2]);
});

void test("the pages opened are those Approve CV sends until a switch or the file moves", () => {
  const opened = inputOf();
  assert.equal(sendsSame(opened, inputOf()), true);
  // The computer moved a switch, or the CV changed under the same proposal.
  assert.equal(sendsSame(opened, inputOf(NEW_REVIEW, { ...CHANGES, off: [1] })), false);
  assert.equal(sendsSame(opened, inputOf(NEW_REVIEW, { ...CHANGES, revision: "b" })), false);
  const off = { ...CHANGES, off: [0, 1, 2] };
  const made = { ...off, original: { ...original, goes: false } };
  assert.equal(sendsSame(inputOf(NEW_REVIEW, off), inputOf(NEW_REVIEW, made)), false);
});

void test("the way back holds after the computer took the switches as they were turned off", () => {
  const asked = { ...CHANGES, off: [1] };
  const own = sending(asked, NEW_REVIEW, true);
  const later = { ...asked, off: [0, 1, 2] };
  const back = sending(later, { ...own, moved: new Map() }, false);
  assert.deepEqual(switchesPress("7", later, back).input, {
    application: "7",
    revision: "a",
    dropped: [1],
  });
});

void test("a change the computer keeps as off stays off until the person moves its switch", () => {
  const changes = { ...CHANGES, off: [1] };
  assert.equal(isKept(changes, NEW_REVIEW, 1), false);
  assert.equal(isKept(changes, keeping(NEW_REVIEW, 1, true), 1), true);
});

void test("comments go in the order of the changes, without the blank ones", () => {
  const review = [
    [2, " Name the city. "],
    [1, "  "],
    [0, "Shorter."],
  ].reduce(
    (now, [index, text]) => commenting(now, Number(index), String(text)),
    keeping(NEW_REVIEW, 1, false),
  );
  const comments = [
    { index: 0, text: "Shorter." },
    { index: 2, text: "Name the city." },
  ];
  assert.deepEqual(commentsPress("7", CHANGES, review).input, {
    application: "7",
    revision: "a",
    comments,
    dropped: [1],
  });
  assert.deepEqual(commentsIn(CHANGES, commenting(review, 0, undefined)), comments.slice(1));
});

void test("a change that moves a line is one change with both of its lines", () => {
  const [, experience] = CHANGES.sections;
  assert.ok(experience !== undefined);
  assert.deepEqual(
    changesUnder(experience).map(({ index, lines }) => [index, lines.length]),
    [
      [1, 2],
      [2, 1],
    ],
  );
});

void test("a CV that changed under the same proposal keeps what the person set", () => {
  const first = { ...CHANGES, proposal: 1 };
  assert.equal(sameProposal(first, { ...first, revision: "b" }), true);
  assert.equal(sameProposal(first, { ...first, proposal: 2 }), false);
  assert.equal(sameProposal(first, null), false);
  // A computer from before proposals were counted names only what the person read.
  assert.equal(sameProposal(CHANGES, { ...CHANGES, revision: "b" }), false);
});
