// Languages by their codes, and the language an answer is kept in (ARCHITECTURE §12.1, §12.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import {
  canonicalCode,
  codeOfLanguage,
  codeOfTag,
  LanguageCode,
  languageIn,
  languageOf,
  mayBeIn,
  UNKNOWN_LANGUAGE,
} from "../src/languages.ts";

const isCode = Schema.is(LanguageCode);

void test("a language's code is taken with its script and region, and a name or a sentence is not", () => {
  for (const code of ["en", "AR", "pt-BR", "zh-Hant", "zh-Hant-TW", "es-419"])
    assert.ok(isCode(code), code);
  for (const words of ["", "e", "English", "en_US", "en-", "en US", "de; drop"])
    assert.ok(!isCode(words), words);
});

void test("two spellings of one code are one language", () => {
  assert.deepEqual(["EN", "pt-br", "ZH-hant"].map(canonicalCode), ["en", "pt-BR", "zh-Hant"]);
});

void test("English on an English form, Arabic letters and bare digits have a known language", () => {
  assert.equal(languageIn("From 1 March", "en-GB"), "en-GB");
  assert.equal(languageIn("من أول مارس", "ar-EG"), "ar-EG");
  assert.equal(languageIn("من أول مارس", "de"), "ar");
  assert.equal(languageIn("60000", "de"), "de");
});

void test("a text many languages could have written has no known language", () => {
  for (const [text, expected] of [
    ["From 1 March", "de"],
    ["Ab dem 1. März", "de"],
    ["À partir du 1er mars", "ar"],
    ["From 1 March", null],
    ["С 1 марта", "ru"],
    ["С 1 марта", "en"],
    ["من أول مارس", "fa"],
    ["از یکم مارس", "ar"],
    ["60000", null],
  ] as const)
    assert.equal(languageIn(text, expected), UNKNOWN_LANGUAGE, `${text} in ${expected}`);
});

void test("Arabic digits do not make a text Arabic", () => {
  assert.equal(languageIn("٣ weeks", "en"), "en");
  assert.equal(languageIn("٣ Wochen", "de"), UNKNOWN_LANGUAGE);
  assert.ok(mayBeIn("٣ weeks", "en"));
  assert.equal(languageIn("٣ أسابيع", "ar"), "ar");
});

void test("a text may be in a language only when its letters are that language's", () => {
  const texts = [
    ["3月1日から", ["ja"], ["ru", "zh", "ko", "th", "he", "de", "ar"]],
    ["データ", ["ja"], ["zh", "ko"]],
    ["可以从三月开始", ["zh", "zh-Hant", "ja"], ["ru", "th", "en"]],
    ["3월 1일부터", ["ko"], ["ja", "zh", "ru"]],
    ["С 1 марта, 10 µm", ["ru", "uk", "bg", "sr"], ["ja", "el", "he", "sr-Latn"]],
    ["Από 1 Μαρτίου", ["el"], ["ru", "ja"]],
    ["מ-1 במרץ", ["he"], ["ru", "ar"]],
    ["1 मार्च से", ["hi", "mr"], ["bn", "ja"]],
    ["ตั้งแต่ 1 มีนาคม", ["th"], ["lo", "ja"]],
    ["از یکم مارس", ["fa", "ar", "ur"], ["he", "ru"]],
    ["SAP のチームで働きたい", ["ja"], ["en", "ru"]],
    ["60000", ["ja", "ru", "de"], []],
  ] as const;
  for (const [text, may, not] of texts) {
    for (const code of may) assert.ok(mayBeIn(text, code), `${text} in ${code}`);
    for (const code of not) assert.ok(!mayBeIn(text, code), `${text} not in ${code}`);
  }
});

void test("a tag that joins its parts with an underscore is read as its code", () => {
  assert.deepEqual(["ar_EG", "zh_Hant_TW", "de-CH"].map(codeOfTag), [
    "ar-EG",
    "zh-Hant-TW",
    "de-CH",
  ]);
  assert.deepEqual(["Arabic", "", "de_"].map(codeOfTag), [undefined, undefined, undefined]);
});

void test("a language named in words is read as its code, by its name in English, Arabic or itself", () => {
  const named = [
    [
      "ar",
      ["Arabic", " arabic ", "Arabic (modern)", "العربية", " اللّغة العربية", "عربي", "العربيّه"],
    ],
    ["en", ["English", "الانجليزية", "الإنكليزية", "إنجليزية"]],
    ["fa", ["Persian", "Farsi", "الفارسية", "فارسی"]],
    ["de", ["German", "Deutsch", "الألمانية", "ألمانية", "المانية"]],
    ["fr", ["French language ", "Français", "Franc\u0327ais"]],
    ["he", ["Hebrew", "עברית"]],
    ["ckb", ["Central Kurdish", "Kurdish (Sorani)"]],
    ["fil", ["Filipino", "Tagalog"]],
    ["ak", ["Akan"]],
    ["zh", ["Chinese", "中文", "Chinese (Mandarin)"]],
    ["zh-Hant", ["Chinese (Traditional)", "Traditional Chinese", "الصينية (التقليدية)"]],
    ["zh-Hans", ["Chinese (Simplified)", "Chinese (Simplified, China)"]],
    ["zh-TW", ["Chinese (Taiwan)"]],
    ["ar-EG", ["Arabic (Egypt)", "العربية (مصر)"]],
    ["sr-Latn", ["Serbian (Latin)"]],
    ["pt-PT", ["Portuguese (Portugal)"]],
  ] as const;
  for (const [code, names] of named)
    for (const name of names) assert.equal(codeOfLanguage(name), code, name);
  assert.deepEqual(["ar_EG", " ar ", "AR", "ara", "pt_br"].map(codeOfLanguage), [
    "ar-EG",
    "ar",
    "ar",
    "ar",
    "pt-BR",
  ]);
  assert.deepEqual(
    ["Klingon, spoken", "", "(Arabic)"].map(codeOfLanguage),
    Array(3).fill(undefined),
  );
});

void test("the digits of a text say nothing of its language", () => {
  assert.equal(languageOf("٣ weeks"), "en");
  assert.equal(languageOf("٣ أسابيع"), "ar");
});
