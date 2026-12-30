// The question cards in the live Workspace (PRD, Journey B step 7, and Questions 15): the card of
// each question the agent asked, the person's answer that settles it, what the application waits
// on, and the ready card's count of fields filled from saved answers and from the person's answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { approval, at, attached, filled, NOW, run, view, WORDS } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const WHY = "Why do you want to work at Kestrel Maps?";
const DRAFT = "I have drawn maps couriers read for five years.";
const ANSWER = "Your maps are read by couriers in the rain, and I want to make them clearer.";
const START = "When could you start?";
const BANK = "Do you have a bank account in the UK?";
const asked = (number: number, question: string, second: number, saveable = true) =>
  ({ kind: "question", number, question, draft: DRAFT, saveable, at: at(second) }) as const;
const answer = (number: number, text: string, second: number, saved = false) =>
  ({ kind: "answer", number, text, saved, at: at(second) }) as const;
const ready: FeedEvent = {
  kind: "handoff",
  reason: "ready_to_submit",
  message: "Read the form, then submit.",
  at: at(45),
};

void test("leaving a field blank settles its card without showing the draft as an answer", () => {
  const question: FeedEvent = { ...asked(1, "Status?", 20), optionalDemographic: true };
  const pending = applicationOf(view([run([question])]), WORDS, NOW).feed.at(-1);
  assert.ok(pending?.kind === "question" && pending.optionalDemographic);
  const done: FeedEvent = { kind: "answer", number: 1, blank: true, saved: false, at: at(25) };
  const shown = applicationOf(view([run([question, done])]), WORDS, NOW);
  const card = shown.feed.at(-1);
  assert.ok(card?.kind === "question");
  assert.equal(card.blank, true);
  assert.equal(card.saved, false);
  assert.equal(card.draft, "");
  assert.deepEqual(card.sentAt, new Date(at(25)));
  assert.notEqual(shown.waiting, "question");
});

void test("a later answer from an older build replaces a blank decision on the card", () => {
  const question: FeedEvent = { ...asked(1, "Status?", 20), optionalDemographic: true };
  const blank: FeedEvent = { kind: "answer", number: 1, blank: true, saved: false, at: at(25) };
  const words = "I prefer not to answer";
  const given = answer(1, words, 30, true);
  const shown = applicationOf(view([run([question, blank, given])]), WORDS, NOW);
  const card = shown.feed.at(-1);
  assert.ok(card?.kind === "question");
  assert.equal(card.blank, undefined);
  assert.equal(card.draft, words);
  assert.equal(card.saved, true);
  assert.deepEqual(card.sentAt, new Date(at(30)));
});

void test("a question the agent asked shows its card with the draft, and the application waits on its answer", () => {
  const events = [filled("First name", 3), asked(1, WHY, 20)];
  const shown = applicationOf(
    view([run(events)], { status: "needsYou", fillDue: false }),
    WORDS,
    NOW,
  );
  assert.deepEqual(
    [shown.waiting, shown.handBack, shown.agentDriving],
    ["question", undefined, false],
  );
  assert.deepEqual(shown.feed.at(-1), {
    kind: "question",
    at: new Date(at(20)),
    number: 1,
    question: WHY,
    draft: DRAFT,
    saved: false,
  });
});

void test("a held question's card takes Yes or No and shows no draft (Question 79)", () => {
  const held = {
    kind: "question",
    number: 1,
    question: BANK,
    draft: "",
    saveable: true,
    yesNo: true,
    at: at(20),
  } as const;
  const shown = applicationOf(view([run([held])], { fillDue: false }), WORDS, NOW);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "question",
    at: new Date(at(20)),
    number: 1,
    question: BANK,
    draft: "",
    saved: false,
    yesNo: true,
  });
  // A question asked before Question 79 carries no yesNo and keeps its text answer.
  const card = applicationOf(view([run([asked(1, WHY, 20)])]), WORDS, NOW).feed.at(-1);
  assert.deepEqual(card, {
    kind: "question",
    at: new Date(at(20)),
    number: 1,
    question: WHY,
    draft: DRAFT,
    saved: false,
  });
});

void test("a question's card shows the options its form offers", () => {
  const options = ["LinkedIn", "A friend", "Other"];
  const events = [{ ...asked(1, "How did you hear about us?", 20), options }];
  const card = applicationOf(view([run(events)]), WORDS, NOW).feed.at(-1);
  assert.deepEqual(card?.kind === "question" ? card.options : [], options);
});

void test("a question about this job only offers no saving", () => {
  const shown = applicationOf(
    view([run([asked(1, WHY, 20, false)])], { fillDue: false }),
    WORDS,
    NOW,
  );
  const card = shown.feed.at(-1);
  assert.equal(card?.kind === "question" ? card.saveable : "no card", false);
});

void test("the person's answer settles its card with their words, when they sent it and whether they saved it", () => {
  const events = [asked(1, START, 20), answer(1, "From 1 March", 30, true)];
  const shown = applicationOf(view([run(events)]), WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "question",
    at: new Date(at(20)),
    number: 1,
    question: START,
    draft: "From 1 March",
    sentAt: new Date(at(30)),
    saved: true,
  });
});

void test("the application waits on the person until every question is answered", () => {
  const events = [asked(1, WHY, 20), asked(2, START, 21), answer(2, "From 1 March", 30)];
  const shown = applicationOf(view([run(events)], { fillDue: false }), WORDS, NOW);
  assert.equal(shown.waiting, "question");
  const cards = shown.feed.filter((item) => item.kind === "question");
  assert.deepEqual(
    cards.map((card) => card.sentAt),
    [undefined, new Date(at(30))],
  );
});

void test("the ready card counts the fields filled from a saved answer and from the person's answers", () => {
  const first = run([approval, asked(1, WHY, 20), answer(1, ANSWER, 30)]);
  const events = [
    filled("First name *", 3),
    filled("When could you start?", 4, "saved"),
    filled("Why do you want to work here? *", 5, "answered"),
    attached,
    ready,
  ];
  const shown = applicationOf(view([first, run(events)], { fillDue: false }), WORDS, NOW);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ready",
    at: new Date(at(45)),
    filled: 3,
    fromProfile: 1,
    fromSaved: 1,
    answered: 1,
    file: { name: "resume.pdf", whose: "madePdf" },
    waits: true,
  });
});

// Found by the council on #209: a ready card's Review the form leads only while the form waits on
// it, so a question asked after it leaves one main action on the screen.
void test("a question asked after the form was ready leaves the ready card without the main action", () => {
  const events = [filled("First name *", 3), attached, ready, asked(1, START, 50)];
  const shown = applicationOf(view([run(events)], { fillDue: false }), WORDS, NOW);
  assert.equal(shown.waiting, "question");
  const card = shown.feed.find((item) => item.kind === "ready");
  assert.equal(card?.kind === "ready" && card.waits, undefined);
});

void test("a draft that translates a saved answer shows that answer with its language", () => {
  const original = { text: "من أول مارس", language: "ar" };
  const shown = applicationOf(view([run([{ ...asked(1, START, 20), original }])]), WORDS, NOW);
  const card = shown.feed.at(-1);
  assert.deepEqual(card?.kind === "question" ? card.original : undefined, original);
});

void test("an answered question's card shows the files that went with the answer, and no other card does", () => {
  const files = {
    pictures: [{ id: 4, name: "route-map.png" }],
    documents: [{ id: 5, name: "notes.pdf", size: 2048 }],
  };
  const events = [asked(1, WHY, 20), asked(2, START, 21), answer(1, ANSWER, 30)];
  const shown = applicationOf(
    view([run(events)], { answerFiles: [{ question: 1, ...files }] }),
    WORDS,
    NOW,
  );
  const cards = shown.feed.flatMap((item) => (item.kind === "question" ? [item] : []));
  assert.deepEqual(
    cards.map((card) => [card.number, card.files?.pictures, card.files?.documents]),
    [
      [1, files.pictures, files.documents],
      [2, undefined, undefined],
    ],
  );
});
