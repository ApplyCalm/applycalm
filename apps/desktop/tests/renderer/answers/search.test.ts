// The search of Saved answers (PRD, Screens: "Searchable"). As T3 Code's sidebar search does, each
// word typed must be in the question or the answer, so a longer search shows fewer answers. Claude
// chose it while the owner was away (PROGRESS, Questions 17).
import assert from "node:assert/strict";
import { test } from "node:test";
import { searchAnswers } from "../../../src/renderer/answers/search.ts";

// Made-up data only (AGENTS.md, rule 8).
const NOTICE = { question: "What is your notice period?", answer: "One month." };
const SALARY = {
  question: "What are your salary expectations?",
  answer: "£58,000 to £64,000 a year, depending on the whole package.",
};
const NOTICE_AR = { question: "ما مدة الإشعار لديك؟", answer: "شَهْرٌ واحد." };
const ALL = [NOTICE, SALARY, NOTICE_AR];

void test("an empty search, or one of spaces, shows every answer in its order", () => {
  assert.deepEqual(searchAnswers(ALL, ""), ALL);
  assert.deepEqual(searchAnswers(ALL, "   "), ALL);
});

void test("a word finds the answers whose question or answer holds it, in any case", () => {
  assert.deepEqual(searchAnswers(ALL, "NOTICE"), [NOTICE]);
  assert.deepEqual(searchAnswers(ALL, "package"), [SALARY]);
  assert.deepEqual(searchAnswers(ALL, "what"), [NOTICE, SALARY]);
});

void test("each word must be found, in the question or the answer, so a second word narrows", () => {
  assert.deepEqual(searchAnswers(ALL, "what month"), [NOTICE]);
  assert.deepEqual(searchAnswers(ALL, "  what   salary  "), [SALARY]);
  assert.deepEqual(searchAnswers(ALL, "notice salary"), []);
});

void test("an Arabic search finds its words with or without their vowel marks", () => {
  assert.deepEqual(searchAnswers(ALL, "شهر"), [NOTICE_AR]);
  assert.deepEqual(searchAnswers(ALL, "الإشعار شَهْرٌ"), [NOTICE_AR]);
});
