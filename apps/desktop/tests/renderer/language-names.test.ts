// The languages the fit card offers, by name in the app's language (ARCHITECTURE §12.5).
import assert from "node:assert/strict";
import { test } from "node:test";
import { languageChoices, nameOfLanguage } from "../../src/renderer/language-names.ts";

void test("a language is named in the app's language, and one with no code of its own as it is written", () => {
  assert.deepEqual(
    [nameOfLanguage("de", "en"), nameOfLanguage("ar", "en"), nameOfLanguage("en", "ar")],
    ["German", "Arabic", "الإنجليزية"],
  );
  assert.equal(nameOfLanguage("Plain English", "en"), "Plain English");
});

void test("the choices hold the languages with a three-letter code that people apply in", () => {
  const named = new Map(languageChoices(["en"], "en").map(({ code, name }) => [name, code]));
  assert.equal(named.get("Cantonese"), "yue");
  assert.equal(named.get("Filipino"), "fil");
  assert.equal(named.get("Central Kurdish"), "ckb");
});

void test("the choices open with the languages given, each once, then every other by name", () => {
  const choices = languageChoices(["pt-br", "en", "pt-BR", "ar", "Plain English"], "en");
  assert.deepEqual(
    choices.slice(0, 3).map(({ code }) => code),
    ["pt-BR", "en", "ar"],
  );
  const others = choices.slice(3).map(({ name }) => name);
  assert.ok(others.length > 100, String(others.length));
  assert.deepEqual(
    others,
    others.toSorted((a, b) => a.localeCompare(b, "en")),
  );
  assert.equal(new Set(choices.map(({ code }) => code)).size, choices.length);
  assert.equal(new Set(choices.map(({ name }) => name)).size, choices.length);
});
