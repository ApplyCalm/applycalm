import assert from "node:assert/strict";
import { test } from "node:test";
import { aroundIn, type Level } from "../src/question.ts";

const YES_NO = { button: true, alike: true };
const OTHER = { button: false, alike: false };
const HELP = { button: true, alike: false };
const RADIO = { button: true, alike: true };

/** The blocks around a control, the nearest first, each with what stands before and after in it. */
const around = (...levels: readonly Partial<Level>[]) => ({
  levels: levels.map(({ before = [], after = [] }) => ({ before, after })),
  whole: true,
});
const wordsOf = (page: ReturnType<typeof around>, role = "button", name = "Yes") => {
  const found = aroundIn(page, { role, name });
  return found === "unread" ? found : found.words;
};

void test("words that say only how to answer do not end the search for the question", () => {
  for (const how of [
    "Required",
    "Select one",
    "Please select one option",
    "Choose all that apply",
    "Tick one box",
    "Select one of the following:",
    "Choose your year",
    "Please tick the month you were born in",
    "*",
    "(one answer)",
    "مطلوب",
    "اختر إجابة واحدة",
    "Month",
  ])
    assert.match(
      wordsOf(around({ after: [[YES_NO]] }, { before: [[how]] }, { before: [["Date of birth"]] })),
      /Date of birth/,
      how,
    );
  const nested = around({ after: [[YES_NO]] }, { before: [["Required"]] }, { before: [["Birth"]] });
  assert.equal(wordsOf(nested), "Birth");
});

void test("words that start by saying what to choose are a question when nothing else asks", () => {
  const page = around({ after: [[YES_NO]] }, { before: [["Choose an office"]] });
  assert.deepEqual(aroundIn(page, { role: "button", name: "Yes" }), {
    words: "Choose an office",
    asks: true,
    paired: true,
  });
});

void test("a button's question ends at the buttons of the one before", () => {
  const page = around(
    { after: [[YES_NO]] },
    { before: [["Can you travel?"], [YES_NO, YES_NO], ["Date of birth"]] },
  );
  assert.deepEqual(aroundIn(page, { role: "button", name: "Yes" }), {
    words: "Can you travel?",
    asks: true,
    paired: true,
  });
});

void test("the question of a radio button or a box is no answer's label, its own or another's", () => {
  // Each label after its button, then each before it.
  const after = around({ before: [["March"], [RADIO]] }, { before: [["Month of birth"]] });
  assert.match(wordsOf(after, "radio", "April"), /Month of birth/);
  const before = around({ before: [["April"]] }, { before: [[RADIO], ["March"], ["Birth month"]] });
  assert.match(wordsOf(before, "radio", "April"), /Birth month/);
  // The first answer's label stands alone before it, and the question is one block further out.
  const inner = around({ before: [["April"], [RADIO], ["March"]] }, { before: [["Birth month"]] });
  assert.match(wordsOf(inner, "radio", "April"), /Birth month/);
  // A box may be one answer of several too.
  for (const role of ["checkbox", "switch"]) {
    assert.match(wordsOf(after, role, "April"), /Month of birth/, role);
    assert.match(wordsOf(inner, role, "April"), /Birth month/, role);
  }
  // The page may write one label in parts.
  const parts = around({ before: [["5 ", "April"]] }, { before: [["Birth month"]] });
  assert.match(wordsOf(parts, "radio", "5 April"), /Birth month/);
});

void test("a help button in a question hides none of it, and one of the question before ends it", () => {
  const help = around({ after: [[YES_NO]] }, { before: [["Month of birth", HELP]] });
  assert.deepEqual(aroundIn(help, { role: "button", name: "Yes" }), {
    words: "Month of birth",
    asks: true,
    paired: true,
  });
  assert.equal(wordsOf(around({ before: [["Birth month", HELP]] }), "radio"), "Birth month");
  const next = around(
    { after: [[YES_NO]] },
    { before: [["Can you travel?"], [HELP], ["Bank account number"]] },
  );
  assert.equal(wordsOf(next), "Can you travel?");
});

void test("another field ends the search, and one the page cut short finds nothing", () => {
  const page = around({ before: [["Required"], [OTHER], ["Date of birth"]], after: [[YES_NO]] });
  assert.deepEqual(aroundIn(page, { role: "button", name: "Yes" }), {
    words: "",
    asks: false,
    paired: true,
  });
  const cut = { ...around({ after: [[YES_NO]] }, { before: [["Required"]] }), whole: false };
  assert.equal(aroundIn(cut, { role: "button", name: "Yes" }), "unread");
  // What the page kept back lies past the question, so it changes nothing.
  const found = { ...around({ before: [["Can you travel?"]], after: [[YES_NO]] }), whole: false };
  assert.equal(wordsOf(found), "Can you travel?");
});
