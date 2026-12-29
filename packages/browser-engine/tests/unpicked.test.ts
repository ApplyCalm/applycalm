// Which words a list shows are an answer picked in it, and which only ask for one (unpicked.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isAnswerIn } from "../src/unpicked.ts";

const ASKED = { role: "combobox", name: "", beside: "Year of birth" };
const ALONE = { role: "combobox", name: "" };
const answersIn = (seen: typeof ALONE, words: readonly string[]) =>
  words.filter((one) => isAnswerIn(one, seen));

void test("words that say how to choose, a date's empty part, a question or a sign are no answer", () => {
  const prompts = [
    "Select...",
    "Select bank",
    "اختر البنك",
    "MM",
    "YYYY",
    "Month of birth",
    "Year of birth:",
    "Bank name: Select bank",
    "Year of birth: YYYY",
    "×",
  ];
  assert.deepEqual(answersIn(ASKED, prompts), []);
  assert.deepEqual(answersIn(ALONE, prompts), []);
});

void test("other words are an answer, also after what the list asks and a colon", () => {
  const picked = [
    "1990",
    "May",
    "AA",
    "Orchard Savings",
    "Month of birth:May",
    "اسم البنك:الراجحي",
  ];
  assert.deepEqual(answersIn(ASKED, picked), picked);
  assert.deepEqual(answersIn(ASKED, ["银行名称工商银行"]), ["银行名称工商银行"]);
  // An answer may ask for something of the person's under another question.
  assert.deepEqual(answersIn(ASKED, ["Savings account"]), ["Savings account"]);
  assert.deepEqual(answersIn(ALONE, ["Savings account", "銀行名を選択してください"]), []);
});

void test("words that ask the person are the question where nothing else asks, and hold no digit", () => {
  assert.deepEqual(answersIn(ALONE, ["Your date of birth", "Your date of birth 7"]), [
    "Your date of birth 7",
  ]);
  assert.deepEqual(answersIn(ASKED, ["Your date of birth"]), ["Your date of birth"]);
});
