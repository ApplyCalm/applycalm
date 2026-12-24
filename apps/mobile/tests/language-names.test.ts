import assert from "node:assert/strict";
import { test } from "node:test";
import { UNKNOWN_LANGUAGE as KEPT } from "@applycalm/core/languages";
import { nameOfLanguage as desktops } from "../../desktop/src/renderer/language-names.ts";
import { nameOfLanguage, UNKNOWN_LANGUAGE } from "../src/language-names.ts";
import NAMES from "../src/language-names.json" with { type: "json" };
import { LANGUAGES } from "../src/languages.ts";

void test("a language has the name the desktop shows for it, in either language", () => {
  for (const language of LANGUAGES)
    for (const code of ["ar", "de", "en", "fil", "fr", "ja", "ur", "zh"])
      assert.equal(nameOfLanguage(code, language), desktops(code, language));
  assert.deepEqual(new Set(Object.keys(NAMES.ar)), new Set(Object.keys(NAMES.en)));
});

void test("a region is left out, and a code without a name has none", () => {
  assert.equal(nameOfLanguage("pt-BR", "en"), "Portuguese");
  assert.equal(nameOfLanguage("EN", "ar"), "الإنجليزية");
  assert.equal(nameOfLanguage("xx", "en"), undefined);
  assert.equal(UNKNOWN_LANGUAGE, KEPT);
  assert.equal(nameOfLanguage(UNKNOWN_LANGUAGE, "en"), undefined);
});
