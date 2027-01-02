import assert from "node:assert/strict";
import { test } from "node:test";
import ar from "../locales/ar/app.json" with { type: "json" };
import en from "../locales/en/app.json" with { type: "json" };
import NAMES from "../src/language-names.json" with { type: "json" };
import {
  directionOf,
  isRightToLeft,
  languageOf,
  LANGUAGES,
  messageResources,
  faceLanguage,
  turnsAround,
  writtenFromRight,
} from "../src/languages.ts";

void test("the phone's first language that the app has is the one shown, and English otherwise", () => {
  assert.equal(languageOf(["ar-EG", "en-GB"]), "ar");
  assert.equal(languageOf(["fr-FR", "ar"]), "ar");
  assert.equal(languageOf(["en_US"]), "en");
  assert.equal(languageOf(["he-IL"]), "en");
  assert.equal(languageOf([]), "en");
});

void test("every language has messages, and only Arabic is read from right to left", () => {
  assert.deepEqual(Object.keys(messageResources()), [...LANGUAGES]);
  assert.deepEqual(messageResources(), { en: { app: en }, ar: { app: ar } });
  assert.deepEqual(LANGUAGES.filter(isRightToLeft), ["ar"]);
});

void test("a page begins at the side its language is written from", () => {
  // Written out, as Bun's own data differs between systems. The e2e test phone-cv-pages asks Electron.
  const right = new Set("ar ckb dv fa he iw ji ps sd ug ur yi".split(" "));
  for (const code of Object.keys(NAMES.en))
    assert.equal(writtenFromRight(code), right.has(code), code);
  assert(writtenFromRight("ar-EG"));
});

void test("a phone turns its own parts around for its first language alone", () => {
  const [arabic, english] = [{ textDirection: "rtl" }, { textDirection: "ltr" }] as const;
  assert.equal(turnsAround([arabic, english]), true);
  assert.equal(turnsAround([english, arabic]), false);
  assert.equal(turnsAround([{ textDirection: null }]), false);
  assert.equal(turnsAround([]), false);
});

void test("a text is set in the typeface that has its letters", () => {
  assert.equal(faceLanguage("Orchard Lane", "en"), "en");
  assert.equal(faceLanguage("بستان لين", "en"), "ar");
  assert.equal(faceLanguage("Orchard Lane", "ar"), "ar");
  assert.equal(faceLanguage(["Orchard Lane"], "en"), "en");
});

/** Every message under `messages`, without the names a person reads in place of `{{…}}`. */
function textsOf(messages: object): string[] {
  return Object.values(messages).flatMap((entry: unknown) =>
    typeof entry === "string" ? [entry] : typeof entry === "object" && entry ? textsOf(entry) : [],
  );
}

/** A number has no direction, so the word after it gives the message its own. */
const afterNumber = (text: string) => text.replace(/^\{\{n(?:umber)?\}\} /, "");

void test("every message starts in its own script, which gives it its direction on a phone", () => {
  for (const [messages, script] of [
    [en, /^\p{Script=Latin}/u],
    [ar, /^[^\p{L}{]*\p{Script=Arabic}/u],
  ] as const)
    assert.deepEqual(
      textsOf(messages).filter((text) => !script.test(afterNumber(text))),
      [],
    );
});

void test("a text begins at the side its own first letter is read from", () => {
  assert.equal(directionOf("No, I can work there now", "rtl"), "ltr");
  assert.equal(directionOf("لا، يمكنني العمل هناك الآن", "ltr"), "rtl");
  assert.equal(directionOf("لدي 3 years", "ltr"), "rtl");
  assert.equal(directionOf("כן", "ltr"), "rtl");
  assert.equal(directionOf("Ελληνικά", "rtl"), "ltr");
  assert.equal(directionOf("はい", "rtl"), "ltr");
});

void test("every script that is read from the right begins there", () => {
  const letters = {
    hebrew: 0x5d0,
    arabic: 0x627,
    syriac: 0x710,
    thaana: 0x780,
    nko: 0x7ca,
    samaritan: 0x800,
    mandaic: 0x840,
    phoenician: 0x10900,
    rohingya: 0x10d00,
    yezidi: 0x10e80,
    adlam: 0x1e900,
  };
  for (const [script, letter] of Object.entries(letters))
    assert.equal(directionOf(String.fromCodePoint(letter), "ltr"), "rtl", script);
});

void test("a text without a letter begins where the text around it does", () => {
  assert.equal(directionOf("3–5", "ltr"), "ltr");
  assert.equal(directionOf("(10+)", "rtl"), "rtl");
  assert.equal(directionOf("", "rtl"), "rtl");
});
