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

void test("a word is found inside a title of a language that writes no spaces", () => {
  const jobs = [
    ["シニアフロントエンドエンジニア【正社員】", "東京都渋谷区", "エンジニア 渋谷"],
    ["デザイナー", "", "エンジニア､デザイナー"],
    ["高级前端工程师（远程）", "上海市", "工程师、设计师"],
    ["วิศวกรซอฟต์แวร์อาวุโส", "กรุงเทพมหานคร", "ซอฟต์แวร์"],
    ["프론트엔드개발자", "서울특별시 강남구", "개발자，디자이너"],
  ] as const;
  for (const [title, place, words] of jobs) {
    assert.ok(matchesWords({ title, place }, words), words);
    assert.ok(!matchesWords({ title: "Keeper", place }, words.split(/[ 、，]/)[0] ?? ""), title);
  }
  // The other scripts still match from a word's start.
  assert.ok(!matchesWords({ title: "Инженер", place: "" }, "женер"));
});

void test("a mark that makes another Japanese letter keeps two words apart", () => {
  const campus = { title: "キャンパス採用担当", place: "" };
  assert.ok(!matchesWords(campus, "バス"));
  assert.ok(!matchesWords({ title: "ハス栽培", place: "" }, "バス"));
  for (const title of ["バス運転士", "\uFF8A\uFF9E\uFF7D運転士", "バス".normalize("NFD")])
    assert.ok(matchesWords({ title, place: "" }, "バス"), title);
  assert.ok(matchesWords(campus, "\uFF77\uFF6C\uFF9D\uFF8A\uFF9F\uFF7D"));
});
