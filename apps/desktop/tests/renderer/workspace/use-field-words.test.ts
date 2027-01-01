// How a chip, its removal button and a draft of fields alone name a field, in both languages.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PointedField } from "@applycalm/core/message-fields";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { fieldWordsIn } from "../../../src/renderer/workspace/use-field-words.ts";

const i18n = createInstance();
await i18n.init({
  resources: { en: { app: en }, ar: { app: ar } },
  defaultNS: "app",
  interpolation: { escapeValue: false },
});
// Made-up data only (AGENTS.md, rule 8).
const asks = (question: string, more: Partial<PointedField> = {}): PointedField => ({
  question,
  kind: "textbox",
  nth: 1,
  of: 1,
  page: "https://jobs.example.com/apply",
  ...more,
});
// Arabic with the digits the person can choose for it, which no English number has.
const LOCALES = { en: "en", ar: "ar-u-nu-arab" } as const;
/** What each of a message's fields reads, without the marks that keep its direction. */
const read = (language: "en" | "ar", fields: readonly PointedField[]) => {
  const words = fieldWordsIn(i18n.getFixedT(language), LOCALES[language]);
  return fields.map((field) => words(field, fields).whole.replace(/[\u2066-\u2069]/gu, ""));
};

const PLACES = {
  en: ["City (1 of 2)", "City (2 of 2)"],
  ar: ["City (١ من ٢)", "City (٢ من ٢)"],
};

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, two fields of a message that would read the same are told apart by what is over each`, () => {
    const now = asks("City", { over: "Current address" });
    const before = asks("City", { over: "Previous address" });
    assert.deepEqual(read(language, [now, before, asks("Phone", { over: "Contact" })]), [
      "City · Current address",
      "City · Previous address",
      "Phone",
    ]);
    // One alone reads as the page shows it, and so does one whose place says which it is.
    assert.deepEqual(read(language, [now]), ["City"]);
    const numbered = read(language, [
      { ...now, of: 2 },
      { ...before, nth: 2, of: 2 },
    ]);
    assert.deepEqual(numbered, PLACES[language]);
    // A field with a group keeps it.
    const inWork = read(language, [
      { ...now, group: "Work" },
      { ...before, group: "Work" },
    ]);
    assert.deepEqual(inWork, ["City · Work · Current address", "City · Work · Previous address"]);
  });
