import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appliedAppearance,
  directionOf,
  firstSupportedLanguage,
  parseSettings,
} from "../../src/shared/settings.ts";

void test("Arabic is written right to left and English left to right", () => {
  assert.equal(directionOf("ar"), "rtl");
  assert.equal(directionOf("en"), "ltr");
});

void test("the first supported system language wins, by its base language", () => {
  assert.equal(firstSupportedLanguage(["fr-FR", "ar-EG", "en-US"]), "ar");
  assert.equal(firstSupportedLanguage(["en-GB", "ar"]), "en");
});

// Some systems write a region after an underscore, as in ar_EG.
void test("a language tag written with an underscore is read by its base language", () => {
  assert.equal(firstSupportedLanguage(["fr_FR", "ar_EG"]), "ar");
  assert.equal(firstSupportedLanguage(["AR_eg"]), "ar");
});

void test("a system with no supported language gets English, the source language", () => {
  assert.equal(firstSupportedLanguage(["fr-FR", "de"]), "en");
  assert.equal(firstSupportedLanguage([]), "en");
});

void test("following the system shows what the system shows", () => {
  assert.equal(appliedAppearance("system", true), "dark");
  assert.equal(appliedAppearance("system", false), "light");
});

void test("a chosen appearance ignores the system", () => {
  assert.equal(appliedAppearance("light", true), "light");
  assert.equal(appliedAppearance("dark", false), "dark");
});

void test("saved settings are read back as they were written", () => {
  assert.deepEqual(parseSettings({ language: "ar", appearance: "dark" }), {
    language: "ar",
    appearance: "dark",
  });
});

void test("a language or an appearance the app does not know is refused", () => {
  assert.throws(() => parseSettings({ language: "fr", appearance: "dark" }));
  assert.throws(() => parseSettings({ language: "en", appearance: "sepia" }));
  assert.throws(() => parseSettings("en"));
});

const ACCOUNT = "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";

void test("Codex accounts and the account runs use are read back as they were written", () => {
  const settings = {
    language: "en",
    appearance: "system",
    codexAccounts: [
      { id: ACCOUNT, name: "Work" },
      { id: "codex-7a1e9c3b-2d4f-4b6a-8c0e-5f7d9b1a3c2e", name: "Side", home: "/made-up/home" },
    ],
    codexAccount: ACCOUNT,
  };
  assert.deepEqual(parseSettings(settings), settings);
});

void test("an account id ApplyCalm would not make, or a blank name, is refused", () => {
  const base = { language: "en", appearance: "system" };
  assert.throws(() => parseSettings({ ...base, codexAccounts: [{ id: "../x", name: "Work" }] }));
  assert.throws(() => parseSettings({ ...base, codexAccounts: [{ id: ACCOUNT, name: "  " }] }));
  assert.throws(() => parseSettings({ ...base, codexAccount: "codex" }));
});

void test("saved OpenCode choices must be eligible direct models", () => {
  const base = { language: "en", appearance: "system" };
  const saved = { ...base, openCode: { source: "direct", model: "mistral/sample" } };
  assert.deepEqual(parseSettings(saved), saved);
  for (const openCode of [
    { source: "free", model: "opencode/hy4-flash-free" },
    { source: "direct", model: "other/sample" },
  ])
    assert.throws(() => parseSettings({ ...base, openCode }));
});
