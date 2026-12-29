// Which cards of an application's feed Your turn shows for each kind. Made-up feed.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import { cardsOf, waitingCards } from "../../../src/renderer/turn/waiting-cards.ts";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 28, 9, minute));
const question = (number: number, more: object = {}): FeedItem => ({
  kind: "question",
  at: at(number),
  number,
  question: `Question ${number}`,
  draft: "",
  saved: false,
  ...more,
});
const cv = (minute: number, more: object = {}): FeedItem => ({
  kind: "cv",
  at: at(minute),
  language: "en",
  name: "Dana Example",
  headline: "Designer",
  sections: [],
  ...more,
});
const ready = (minute: number, more: object = {}): FeedItem => ({
  kind: "ready",
  at: at(minute),
  filled: 9,
  fromProfile: 7,
  fromSaved: 1,
  answered: 1,
  ...more,
});
const site = (minute: number, more: object = {}): FeedItem => ({
  kind: "site",
  at: at(minute),
  address: "jobs.example/7",
  domain: "jobs.example",
  ...more,
});
const minutes = (items: readonly FeedItem[]) => items.map((item) => item.at.getUTCMinutes());

void test("every question with no answer is shown, and none that is sent or closed", () => {
  const feed = [
    question(1, { sentAt: at(5) }),
    question(2),
    question(3, { closed: true }),
    question(4),
  ];
  assert.deepEqual(minutes(waitingCards(feed, "questions")), [2, 4]);
});

void test("the CV card that waits is the last one, while it is not approved", () => {
  assert.deepEqual(minutes(waitingCards([cv(1), cv(6)], "changes")), [6]);
  assert.deepEqual(waitingCards([cv(1), cv(6, { approvedAt: at(7) })], "changes"), []);
});

void test("the form to submit is the last ready card, or what the person applies with by hand", () => {
  assert.deepEqual(minutes(waitingCards([ready(1), ready(8)], "ready")), [8]);
  const pack: FeedItem = { kind: "pack", at: at(9), file: "cv.pdf", answers: [], note: "" };
  assert.deepEqual(minutes(waitingCards([ready(1, { gone: "over" }), pack], "ready")), [9]);
  assert.deepEqual(waitingCards([ready(1, { sent: "yes" })], "ready"), []);
});

void test("the address card is the last one the person has not answered", () => {
  assert.deepEqual(minutes(waitingCards([site(1, { answer: "yes" }), site(5)], "addresses")), [5]);
  assert.deepEqual(waitingCards([site(1, { answer: "no" })], "addresses"), []);
  assert.deepEqual(waitingCards([site(1, { closed: true })], "addresses"), []);
});

void test("one that waits no more for this has nothing to show, and is not called unread", () => {
  const feed = [question(1, { sentAt: at(5) })];
  assert.deepEqual(cardsOf({ feed }, "questions"), { due: false, cards: [] });
  assert.equal(cardsOf({ feed, waiting: "form" }, "questions").due, false);
  assert.equal(cardsOf({ feed, waiting: "question" }, "questions").due, true);
});
