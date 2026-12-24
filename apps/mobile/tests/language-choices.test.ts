import assert from "node:assert/strict";
import { test } from "node:test";
import { languageChoices as desktops } from "../../desktop/src/renderer/language-names.ts";
import { languageChoices, languagesWith } from "../src/language-choices.ts";
import { LANGUAGES } from "../src/languages.ts";

void test("the list holds the desktop's languages in the desktop's order", () => {
  for (const language of LANGUAGES)
    for (const first of [["de", "ar", "de"], ["en"], ["fr", "ur"]])
      assert.deepEqual(
        languageChoices(first, language),
        desktops([...first, ...LANGUAGES], language),
      );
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
  assert(found("en", "volapuk").includes("vo"));
  assert(found("ar", "الالمانية").includes("de"));
  assert.deepEqual(found("en", "qqqq"), []);
  assert.equal(found("en", "").length, languageChoices(["de"], "en").length);
});
