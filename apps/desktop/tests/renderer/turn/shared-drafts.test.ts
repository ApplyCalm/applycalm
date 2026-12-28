// The answer the person begins for several forms: their words go to the shared card and back to a
// form's own one, and never over what stands there. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  draftOf,
  hasFiles,
  notAgain,
  onShow,
  ownWords,
  setOf,
  sharedDrafts,
} from "../../../src/renderer/turn/shared-drafts.ts";
import { answers } from "../../../src/renderer/workspace/answer-draft.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import type { AskedQuestion } from "../../../src/shared/asked-questions.ts";

const ask = (application: string, draft = ""): AskedQuestion => ({
  application,
  number: 1,
  at: "2026-12-28T10:00:00.000Z",
  question: "What is your notice period?",
  draft,
  same: "notice",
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

void test("a form's own card takes the words it is given, and its tick for the others goes", () => {
  sharedDrafts.tick(ask("2"), true);
  sharedDrafts.alone(ask("2"), { text: "Six weeks", save: true });
  assert.deepEqual(answers.get("2/1"), { text: "Six weeks", save: true });
  writes("3", "My own words");
  sharedDrafts.alone(ask("3"), { text: "Six weeks", save: false });
  assert.equal(ownWords(ask("3")), "Six weeks");
  sharedDrafts.alone(ask("4"), { text: undefined, save: true });
  assert.equal(answers.get("4/1"), undefined);
});

void test("an answer that was kept leaves no words behind", () => {
  writes("5", "Two weeks");
  sharedDrafts.answered([ask("5")]);
  assert.equal(ownWords(ask("5")), undefined);
});

void test("an answer with files is known by them", () => {
  assert.equal(hasFiles(ask("6")), false);
  const file = { kind: "txt", key: "a", name: "notes.txt", text: "Notes", size: 5 } as const;
  boxes.change("6/question/1", (box) => ({ ...box, pictures: [file] }));
  assert.equal(hasFiles(ask("6")), true);
});

const SEEN = new Set(["7/1", "8/1"]);
const NOTICE = "notice";
/** Forgets all of the shared answer, as each test begins with none. */
const forget = (...applications: string[]) => {
  sharedDrafts.drop(NOTICE);
  sharedDrafts.answered(applications.map((id) => ask(id)));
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
  forget("7", "8");
});

void test("one brought over a shared answer keeps the words that stood there", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  writes("9", "Three weeks");
  sharedDrafts.together(ask("9"), [ask("7"), ask("8"), ask("9")]);
  const { text, mine } = draftOf(NOTICE) ?? {};
  assert.deepEqual([text, mine], ["Three weeks", ["Six weeks"]]);
  forget("7", "8", "9");
});

const holds = (application: string) => {
  const draft = draftOf(NOTICE);
  return setOf(new Map(), new Map(draft && [[NOTICE, draft]])).holds(ask(application));
};

void test("words typed for several forms go to a form's own card only where none are lost", () => {
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  assert.equal(holds("7"), false, "its card is empty");
  writes("7", "4 weeks");
  assert.equal(holds("7"), true, "its card has other words");
  sharedDrafts.put(NOTICE, SEEN, "One month", "8/1");
  assert.equal(holds("8"), true, "the list has words with no place there");
  forget("7", "8");
  sharedDrafts.put(NOTICE, SEEN, "One month", "8/1");
  assert.equal(holds("8"), false, "the agent's draft is on its card");
  forget();
});

void test("what is on show for a form is the shared answer, or that of its own card", () => {
  const one = ask("7", "One month");
  assert.deepEqual(onShow(one), { text: "One month", save: false });
  sharedDrafts.write(NOTICE, SEEN, "Six weeks", "field");
  sharedDrafts.save(NOTICE, SEEN, true);
  assert.deepEqual(onShow(one), { text: "Six weeks", save: true });
  sharedDrafts.tick(one, false);
  assert.deepEqual(onShow(one), { text: "One month", save: false });
  writes("7", "4 weeks");
  assert.deepEqual(onShow(one), { text: "4 weeks", save: true });
  // Its own words again as the agent wrote them are what stands there.
  writes("7", "One month");
  assert.equal(onShow(one).text, "One month");
  forget("7");
});

void test("an empty card has nothing to send again, and one with files sends them itself", () => {
  writes("7", "4 weeks");
  assert.equal(notAgain(ask("7")), undefined);
  writes("7", "  ");
  assert.equal(notAgain(ask("7")), "empty");
  assert.equal(notAgain(ask("6")), "files");
  forget("7");
});
