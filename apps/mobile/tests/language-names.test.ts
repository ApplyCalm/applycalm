import assert from "node:assert/strict";
import { test } from "node:test";
import { UNKNOWN_LANGUAGE as KEPT } from "@applycalm/core/languages";
import { nameOfLanguage, UNKNOWN_LANGUAGE } from "../src/language-names.ts";
import NAMES from "../src/language-names.json" with { type: "json" };

// Every name is held against Electron's own in desktop/tests/e2e/phone-cv-pages.e2e.ts.
void test("a language has its name in either language", () => {
  for (const [code, en, ar] of [
    ["ar", "Arabic", "العربية"],
    ["ckb", "Central Kurdish", "السورانية الكردية"],
    ["de", "German", "الألمانية"],
    ["fil", "Filipino", "الفلبينية"],
    ["ja", "Japanese", "اليابانية"],
  ] as const)
    assert.deepEqual([nameOfLanguage(code, "en"), nameOfLanguage(code, "ar")], [en, ar]);
  assert.deepEqual(new Set(Object.keys(NAMES.ar)), new Set(Object.keys(NAMES.en)));
});

void test("a region is left out, and a code without a name has none", () => {
  assert.equal(nameOfLanguage("pt-BR", "en"), "Portuguese");
  assert.equal(nameOfLanguage("EN", "ar"), "الإنجليزية");
  assert.equal(nameOfLanguage("xx", "en"), undefined);
  assert.equal(UNKNOWN_LANGUAGE, KEPT);
  assert.equal(nameOfLanguage(UNKNOWN_LANGUAGE, "en"), undefined);
});
