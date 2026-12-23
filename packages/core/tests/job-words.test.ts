// The few words that limit a followed employer's jobs (ARCHITECTURE §6.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesWords } from "../src/job-words.ts";

const KEEPER = { title: "Senior Orchard Keeper (Part-time)", place: "Leeds, UK" };

void test("no words leave every job in", () => {
  for (const words of ["", "  ", " , ,"]) assert.ok(matchesWords(KEEPER, words), words);
});

void test("every word must begin a word of the title or the place, in any order", () => {
  for (const words of ["keeper", "ORCHARD leeds", "leeds keep", "part-time"])
    assert.ok(matchesWords(KEEPER, words), words);
  for (const words of ["keeper York", "chard", "designer"])
    assert.ok(!matchesWords(KEEPER, words), words);
});

void test("a word may begin after a hyphen or a dash", () => {
  for (const title of ["UX-Designer", "Lead\u2013Designer"])
    assert.ok(matchesWords({ title, place: "" }, "designer"), title);
  assert.ok(matchesWords(KEEPER, "time"));
  assert.ok(!matchesWords(KEEPER, "part-timer"));
});

void test("a comma in either script gives another choice", () => {
  for (const words of ["designer, keeper", "designer، keeper", "york,,leeds"])
    assert.ok(matchesWords(KEEPER, words), words);
  assert.ok(!matchesWords(KEEPER, "designer, york"));
});

void test("marks, letter case and the Arabic article make no difference", () => {
  const designer = { title: "مُصمّم المنتجات", place: "القاهرة" };
  for (const words of ["المصمم", "منتجات القاهرة", "قاهرة"])
    assert.ok(matchesWords(designer, words), words);
  assert.ok(matchesWords({ title: "Développeur", place: "Orléans" }, "developpeur orleans"));
});

void test("a word keeps the signs that are part of its name", () => {
  const job = { title: "C++ Engineer", place: "" };
  assert.ok(matchesWords(job, "c++"));
  assert.ok(!matchesWords({ title: "C# Engineer", place: "" }, "c++"));
});

void test("a word after a hyphen is found without its Arabic article too", () => {
  const job = { title: "تصميم-المنتجات", place: "" };
  assert.equal(matchesWords(job, "منتجات"), true);
  assert.equal(matchesWords(job, "المنتجات"), true);
});
