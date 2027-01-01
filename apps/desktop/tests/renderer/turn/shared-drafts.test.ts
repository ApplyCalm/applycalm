// The answer the person begins for several forms: their words go to the shared card and back to a
// form's own one, and never over what stands there. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  draftOf,
  hasFiles,
  notAgain,
  ownWords,
  sharedDrafts,
  shownFor,
} from "../../../src/renderer/turn/shared-drafts.ts";
import { answers } from "../../../src/renderer/workspace/answer-draft.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import type { AskedQuestion } from "../../../src/shared/asked-questions.ts";
import { ANSWER_MAX } from "../../../src/shared/job.ts";

const ask = (application: string, draft = ""): AskedQuestion => ({
  application,
  number: 1,
  at: "2026-12-28T10:00:00.000Z",
  question: "What is your notice period?",
  draft,
  same: "notice",
});
const choices = (application: string, draft = "") => ({
  ...ask(application, draft),
  options: ["Yes", "No"],
});
const writes = (application: string, text: string) =>
  answers.change(`${application}/1`, () => ({ text, save: true }));

void test("words count as the person's once they differ from the agent's draft", () => {
  assert.equal(ownWords(ask("1", "One month")), undefined);
  writes("1", "One month ");
  assert.equal(ownWords(ask("1", "One month")), undefined);
  writes("1", "Two months");
  assert.equal(ownWords(ask("1", "One month")), "Two months");
});

void test("an answer that was kept leaves no words behind", () => {
  writes("5", "Two weeks");
  sharedDrafts.answered([ask("5")]);
  assert.equal(ownWords(ask("5")), undefined);
});

const FILE = { kind: "txt", key: "a", name: "notes.txt", text: "Notes", size: 5 } as const;
const attach = (...pictures: readonly (typeof FILE)[]) =>
  boxes.change("6/question/1", (box) => ({ ...box, pictures }));

void test("an answer with files is known by them", () => {
  assert.equal(hasFiles(ask("6")), false);
  attach(FILE);
  assert.equal(hasFiles(ask("6")), true);
  attach();
});

const SEEN = new Set(["7/1", "8/1"]);
const NOTICE = "notice";
/** Forgets all of the shared answer, as each test begins with none. */
const forget = () => {
  sharedDrafts.settle(() => true, new Set(), "");
  sharedDrafts.answered(["7", "8", "9"].map((id) => ask(id)));
};

void test("a tick and words that come one upon the other keep each other", () => {
  sharedDrafts.save(NOTICE, SEEN, true);
  sharedDrafts.write(NOTICE, new Set(), "Two weeks", "field");
  const { text, save, seen } = draftOf(NOTICE) ?? {};
  assert.deepEqual([text, save, seen], ["Two weeks", true, SEEN]);
  forget();
  assert.equal(draftOf(NOTICE), undefined);
});

void test("each pick makes a new field, also of the words that were picked before", () => {
  const picks = ["One month", "One month"].map((text) => {
    sharedDrafts.put(NOTICE, SEEN, text);
    const field = draftOf(NOTICE)?.field ?? "";
    sharedDrafts.write(NOTICE, SEEN, "Two months", field);
    assert.equal(draftOf(NOTICE)?.field, field, "typing keeps the field");
    return field;
  });
  assert.equal(new Set(picks).size, 2);
  forget();
});

void test("whatever the person typed stays in the list as something else takes its place", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.put(NOTICE, SEEN, "One month", "7/1");
  assert.deepEqual([draftOf(NOTICE)?.mine, draftOf(NOTICE)?.from], [["Six weeks"], "7/1"]);
  sharedDrafts.write(NOTICE, SEEN, "One month, or less", "field");
  sharedDrafts.put(NOTICE, SEEN, "4 weeks", "8/1");
  assert.deepEqual(draftOf(NOTICE)?.mine, ["Six weeks", "One month, or less"]);
  // Words taken from that list, and the agent's own, are in it or beside it already.
  sharedDrafts.put(NOTICE, SEEN, "Six weeks");
  sharedDrafts.put(NOTICE, SEEN, "4 weeks", "8/1");
  assert.deepEqual(draftOf(NOTICE)?.mine, ["Six weeks", "One month, or less"]);
  forget();
});

void test("an answer brought from a form's own card has its words and its tick", () => {
  writes("7", "Three weeks");
  sharedDrafts.together(ask("7"), [ask("7"), ask("8")]);
  const { text, save } = draftOf(NOTICE) ?? {};
  assert.deepEqual([text, save], ["Three weeks", true]);
  forget();
});

void test("one brought over a shared answer keeps the words that stood there", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  writes("9", "Three weeks");
  sharedDrafts.together(ask("9"), [ask("7"), ask("8"), ask("9")]);
  const { text, mine } = draftOf(NOTICE) ?? {};
  assert.deepEqual([text, mine], ["Three weeks", ["Six weeks"]]);
  forget();
});

void test("one brought from a card with the agent's draft, or with Save alone, has what stood there", () => {
  sharedDrafts.together(ask("7", "One month"), [ask("7", "One month"), ask("8", "4 weeks")]);
  const { text, from } = draftOf(NOTICE) ?? {};
  assert.deepEqual([text, from], ["One month", "7/1"]);
  assert.deepEqual(shownFor(ask("8", "4 weeks")), { text: "One month", save: false });
  forget();
  answers.change("7/1", () => ({ text: "One month", save: true }));
  sharedDrafts.together(ask("7", "One month"), [ask("7", "One month"), ask("8")]);
  assert.deepEqual(shownFor(ask("8")), { text: "One month", save: true });
  forget();
  // An empty card takes no words away from the shared one.
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.together(ask("9"), [ask("9"), ask("8")]);
  assert.deepEqual([draftOf(NOTICE)?.text, draftOf(NOTICE)?.seen.size], ["Six weeks", 3]);
  forget();
});

void test("other words brought to the shared card are saved only as their own card says", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.save(NOTICE, SEEN, true);
  sharedDrafts.together(ask("9"), [ask("9"), ask("8")]);
  assert.equal(draftOf(NOTICE)?.save, true, "an empty card changes nothing");
  sharedDrafts.together(ask("9", "Six weeks"), [ask("9", "Six weeks"), ask("8")]);
  assert.equal(draftOf(NOTICE)?.save, true, "nor do the same words");
  sharedDrafts.together(ask("9", "One month"), [ask("9", "One month"), ask("8")]);
  assert.deepEqual([draftOf(NOTICE)?.text, draftOf(NOTICE)?.save], ["One month", false]);
  forget();
});

void test("a choice in another form's case is the same words, and keeps the Save of the shared card", () => {
  sharedDrafts.write(NOTICE, SEEN, "Yes", "field");
  sharedDrafts.save(NOTICE, SEEN, true);
  sharedDrafts.together(choices("9", "YES"), [choices("9", "YES"), choices("8")]);
  assert.equal(draftOf(NOTICE)?.save, true);
  forget();
});

void test("an empty card with Save on asks to save no words of the shared one", () => {
  answers.change("9/1", () => ({ text: "", save: true }));
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.together(ask("9"), [ask("9"), ask("8")]);
  assert.deepEqual([draftOf(NOTICE)?.text, draftOf(NOTICE)?.save], ["Six weeks", false]);
  forget();
});

void test("Save stays on for the draft its forms agree on, and for a card that waits for words", () => {
  const all = ["7", "8", "9"].map((id) => ask(id, "Six weeks"));
  sharedDrafts.save(NOTICE, new Set(["7/1", "8/1", "9/1"]), true);
  const last = ask("9", "Six weeks");
  sharedDrafts.tick(last, false);
  sharedDrafts.together(last, all);
  assert.deepEqual([draftOf(NOTICE)?.text, draftOf(NOTICE)?.save], ["Six weeks", true]);
  forget();
  answers.change("9/1", () => ({ text: "", save: true }));
  sharedDrafts.together(ask("9"), [ask("9"), ask("8")]);
  assert.equal(draftOf(NOTICE)?.save, true, "no words stand there yet");
  forget();
});

void test("a form whose own card says to save its answer goes with no others by itself", () => {
  answers.change("7/1", () => ({ text: "One month", save: true }));
  sharedDrafts.save(NOTICE, SEEN, false);
  assert.deepEqual(shownFor(ask("7", "One month")), { text: "One month", save: true });
  forget();
});

void test("what is on show for a form is the shared answer, or that of its own card", () => {
  const one = ask("7", "One month");
  assert.deepEqual(shownFor(one), { text: "One month", save: false });
  sharedDrafts.save(NOTICE, SEEN, true);
  assert.deepEqual(shownFor(one), { text: "One month", save: true }, "the draft they agree on");
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  assert.deepEqual(shownFor(one), { text: "Six weeks", save: true });
  sharedDrafts.tick(one, false);
  assert.deepEqual(shownFor(one), { text: "One month", save: false });
  writes("7", "4 weeks");
  assert.deepEqual(shownFor(one), { text: "4 weeks", save: true });
  // Their words again as the agent wrote them are what stands there.
  writes("7", "One month");
  assert.equal(shownFor(one).text, "One month");
  forget();
});

const isOver =
  (...over: string[]) =>
  (key: string) =>
    over.includes(key);

void test("a shared answer waits for a form that was put aside, and ends with the last of its own", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.settle(isOver("7/1"), new Set(), "");
  assert.deepEqual(
    [draftOf(NOTICE)?.text, [...(draftOf(NOTICE)?.seen ?? [])]],
    ["Six weeks", ["8/1"]],
  );
  // Its own card is no matter of the shared one, which knows of no answer sent there.
  writes("8", "4 weeks");
  // A form that asked later and has no tick keeps no old words alive.
  sharedDrafts.settle(isOver("8/1"), new Set(), "");
  assert.deepEqual([draftOf(NOTICE), ownWords(ask("8"))], [undefined, "4 weeks"]);
  sharedDrafts.answered([ask("8")]);
});

void test("one with a tick is among its own, and the card in hand keeps its words", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.tick(ask("9"), true);
  sharedDrafts.settle(isOver("7/1", "8/1"), new Set(["9/1"]), "");
  assert.equal(shownFor(ask("9")).text, "Six weeks");
  sharedDrafts.settle(isOver("9/1"), new Set(), NOTICE);
  assert.equal(draftOf(NOTICE)?.text, "Six weeks");
  forget();
});

void test("a tick ends with its shared card, and one taken out stays out", () => {
  sharedDrafts.tick(ask("7"), true);
  sharedDrafts.tick(ask("8"), false);
  sharedDrafts.settle(isOver(), new Set(["7/1"]), "");
  sharedDrafts.save(NOTICE, new Set(), true);
  assert.equal(shownFor(ask("7")).save, true, "it is on the card");
  sharedDrafts.settle(isOver(), new Set(), NOTICE);
  assert.equal(shownFor(ask("7")).save, false, "its card went");
  sharedDrafts.save(NOTICE, SEEN, true);
  assert.equal(shownFor(ask("8")).save, false);
  sharedDrafts.answered([ask("7"), ask("8")]);
  forget();
});

void test("an empty card has nothing to send again, and one with files sends them itself", () => {
  writes("7", "4 weeks");
  assert.equal(notAgain(ask("7")), undefined);
  writes("7", "  ");
  assert.equal(notAgain(ask("7")), "empty");
  attach(FILE);
  assert.equal(notAgain(ask("6")), "files");
  attach();
  writes("7", `${"a".repeat(ANSWER_MAX)} `);
  assert.equal(notAgain(ask("7")), undefined);
  writes("7", "a".repeat(ANSWER_MAX + 1));
  assert.equal(notAgain(ask("7")), "long");
  forget();
});
