// Languages by their codes, and the language an answer is kept in (ARCHITECTURE §12.1, §12.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { canonicalCode, LanguageCode, languageIn } from "../src/languages.ts";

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

void test("a text is in the language it was asked for in when its letters are that language's", () => {
  assert.equal(languageIn("Ab dem 1. März", "de"), "de");
  assert.equal(languageIn("С 1 марта", "ru"), "ru");
  assert.equal(languageIn("من أول مارس", "fa"), "fa");
  assert.equal(languageIn("60000", "de"), "de");
});

void test("a text whose letters are another language's takes its own", () => {
  assert.equal(languageIn("من أول مارس", "de"), "ar");
  assert.equal(languageIn("From 1 March", "ar"), "en");
  assert.equal(languageIn("From 1 March", "ja"), "en");
});
