import assert from "node:assert/strict";
import { test } from "node:test";
import { isLanguageCode } from "@applycalm/core/languages";
import { isCode, languageChoices, languagesWith } from "../src/language-choices.ts";
import NAMES from "../src/language-names.json" with { type: "json" };
import { LANGUAGES } from "../src/languages.ts";

// That the list is the desktop's own, name by name, is checked in Electron, whose language data the
// desktop shows (desktop/tests/e2e/phone-cv-pages.e2e.ts). Bun's differs between systems.

const codesOf = (first: readonly string[], language: (typeof LANGUAGES)[number]) =>
  languageChoices(first, language).map(({ code }) => code);

void test("the list opens with the languages given, then the app's own", () => {
  const heads: readonly (readonly [readonly string[], string])[] = [
    [["de", "ar", "de"], "de ar en"],
    [["en"], "en ar"],
    [["fr", "ur"], "fr ur en ar"],
    [["English", "الألمانية", "fr"], "fr en ar"],
  ];
  for (const language of LANGUAGES)
    for (const [first, head] of heads)
      assert(codesOf(first, language).join(" ").startsWith(`${head} `));
});

void test("the other languages follow in the order of their names, each name once", () => {
  // Codes that stand for a language with a newer code are no choice of their own.
  const old = ["in", "iw", "ji", "jw", "mo", "sh", "tl"];
  for (const language of LANGUAGES) {
    const kept = Object.entries(NAMES[language]).filter(([code]) => !old.includes(code));
    const byName = new Set(kept.map(([, name]) => name));
    const own = LANGUAGES.map((code) => NAMES[language][code]);
    const names = languageChoices([], language).map(({ name }) => name);
    assert.deepEqual(names, [...new Set([...own, ...byName])]);
    assert.deepEqual(
      codesOf([], language).filter((code) => old.includes(code)),
      [],
    );
  }
});

void test("a CV that keeps its language as a word leaves the choice of that language as it is", () => {
  const choices = languageChoices(["de", "English"], "en");
  assert.deepEqual(choices.find(({ name }) => name === "English")?.code, "en");
  for (const code of ["en", "EN", "pt-BR", "zh-Hant-TW", "es-419", "English", "e", "en_US", ""])
    assert.equal(isCode(code), isLanguageCode(code), code);
});

void test("the list opens in the phone's engine, which has no toSorted", () => {
  const kept = Reflect.get(Array.prototype, "toSorted");
  Reflect.set(Array.prototype, "toSorted", undefined);
  try {
    assert.equal(languageChoices(["de"], "en")[0]?.name, "German");
  } finally {
    Reflect.set(Array.prototype, "toSorted", kept);
  }
});

void test("a posting in a language of one country keeps its code, and stands once", () => {
  const choices = languageChoices(["pt-BR", "pt"], "en");
  assert.deepEqual(choices[0], { code: "pt-BR", name: "Portuguese" });
  assert.equal(choices.filter(({ name }) => name === "Portuguese").length, 1);
});

const found = (language: (typeof LANGUAGES)[number], typed: string) =>
  languagesWith(languageChoices(["de"], language), typed).map(({ code }) => code);

void test("a search finds a language without its marks and its capitals", () => {
  assert(found("en", " GERM").includes("de"));
  assert(found("en", "bokmal").includes("nb"));
  assert(found("ar", "الالمانية").includes("de"));
  assert.deepEqual(found("en", "qqqq"), []);
  assert.equal(found("en", "").length, languageChoices(["de"], "en").length);
});
