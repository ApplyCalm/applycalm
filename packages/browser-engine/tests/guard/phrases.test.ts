// How the phrases of the language tables are found in a text (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fold } from "../../src/guard/fold.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import {
  endOf,
  finderOf,
  type Finder,
  followedOf,
  onlyOf,
  type Phrase,
  startOf,
} from "../../src/guard/phrases.ts";

const spaced = (list: string): Phrase[] =>
  phrasesOf(list).map((text) => ({ text, unspaced: false }));
const unspaced = (list: string): Phrase[] =>
  phrasesOf(list).map((text) => ({ text, unspaced: true }));
const finds = (finder: Finder, text: string) => finder(fold(text));

void test("a table's list is read at its commas, and none is an empty one", () => {
  assert.deepEqual(phrasesOf("a b,  c , "), ["a b", "c"]);
  assert.deepEqual(phrasesOf(undefined), []);
});

void test("a phrase counts as whole words, with any ending where a star says so", () => {
  const word = finderOf(spaced("heslo"));
  assert.equal(finds(word, "Nové heslo"), true);
  assert.equal(finds(word, "Heslovník"), false);
  const cased = finderOf(spaced("doğum tarih*"));
  assert.equal(finds(cased, "Doğum tarihiniz nedir?"), true);
  assert.equal(finds(cased, "Doğum yeri"), false);
  const glued = finderOf(spaced("*geheimnummer"));
  assert.equal(finds(glued, "Ihre Kontogeheimnummer"), true);
});

void test("a phrase of a language without spaces counts wherever it stands", () => {
  const word = finderOf(unspaced("生年月日"));
  assert.equal(finds(word, "ご本人の生年月日を入力"), true);
  assert.equal(finds(word, "生年 月日"), true);
  assert.equal(finds(word, "入社年月日"), false);
});

void test("a phrase marked whole is found only as the whole of a name", () => {
  const phrases = spaced("=lahir");
  assert.equal(finds(finderOf(phrases), "Tempat lahir"), false);
  assert.equal(finds(onlyOf(phrases, []), "Lahir"), true);
  assert.equal(finds(onlyOf(phrases, []), "Tempat lahir"), false);
});

void test("words that ask are left out of a whole name, and a sentence is no name", () => {
  const only = onlyOf(spaced("numer"), spaced("proszę, podaj"));
  assert.equal(finds(only, "Proszę podaj numer"), true);
  assert.equal(finds(only, "numer numer numer numer numer numer numer"), false);
  assert.equal(finds(onlyOf(unspaced("番号"), unspaced("を入力")), "番号を入力"), true);
});

void test("a phrase is found at a name's start, after words that may stand before it, and at its end", () => {
  const starts = startOf(spaced("weiter"), spaced("speichern, und"));
  assert.equal(finds(starts, "Speichern und weiter"), true);
  assert.equal(finds(starts, "Nicht weiter"), false);
  assert.equal(finds(startOf(unspaced("次へ"), unspaced("保存して")), "保存して次へ"), true);
  assert.equal(finds(endOf(spaced("ekle")), "Deneyim ekle"), true);
  assert.equal(finds(endOf(spaced("ekle")), "Ekle ve gör"), false);
  assert.equal(finds(endOf(unspaced("追加")), "職歴を追加"), true);
});

void test("two words count together only with few words between them", () => {
  const both = followedOf(spaced("numero"), spaced("passaporto"), 3);
  assert.equal(finds(both, "Numero del suo passaporto"), true);
  assert.equal(finds(both, "Numero di telefono, se diverso da quello del passaporto"), false);
  const run = followedOf(unspaced("护照"), unspaced("号"), 3);
  assert.equal(finds(run, "护照的号码"), true);
});

void test("no phrases find nothing", () => {
  assert.equal(finds(finderOf([]), "anything"), false);
  assert.equal(finds(endOf([]), "anything"), false);
  assert.equal(finds(onlyOf([], []), "anything"), false);
});
