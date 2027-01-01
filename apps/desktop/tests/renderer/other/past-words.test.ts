// The words for a step of an application's history. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { pastWord } from "../../../src/renderer/other/past-words.ts";

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { translation: en } } });

void test("a step says whose it was, and one this app does not know says nothing", () => {
  assert.equal(pastWord(i18n.t, "filled"), en.other.past.filled);
  assert.equal(pastWord(i18n.t, "choseCv"), en.other.past.choseCv);
  assert.equal(pastWord(i18n.t, "toString"), undefined);
});
