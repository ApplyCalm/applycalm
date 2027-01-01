// What the line under the live page tells the person, in both languages.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Line } from "@applycalm/core/phone-side/live/line";
import type { TFunction } from "i18next";
import { lineTexts } from "../../../src/screens/live/line-texts.ts";
import { wordsIn } from "../../../src/words.ts";

for (const [language, control, computer] of [
  ["en", /[Tt]ake control/u, /your computer/u],
  ["ar", /تولَّ التحكم/u, /حاسوبك/u],
] as const) {
  const { t }: { readonly t: TFunction } = wordsIn(language);
  const texts = lineTexts(t);

  void test(`in ${language}, no two lines under the page say the same`, () => {
    const all = Object.values(texts);
    assert.equal(new Set(all).size, all.length);
  });

  void test(`in ${language}, a line that only a phone with control can act on says to take it`, () => {
    const needs: readonly Line[] = [
      "message",
      "takeToSend",
      "takeNotOpened",
      "takeCrashed",
      "takeFirst",
      "taken",
    ];
    for (const line of needs) assert.match(texts[line], control, line);
    const has: readonly Line[] = ["held", "notOpened", "crashed", "yours", "review", "formSent"];
    for (const line of has) assert.doesNotMatch(texts[line], control, line);
  });

  void test(`in ${language}, a line on what the phone cannot do names the computer`, () => {
    const there: readonly Line[] = [
      "messageThere",
      "notOpenedThere",
      "crashedThere",
      "stands",
      "ownSetup",
      "pointing",
    ];
    for (const line of there) assert.match(texts[line], computer, line);
  });

  void test(`in ${language}, a form that went out is for Hand back, and a held one for Send it`, () => {
    assert.ok(texts.formSent.includes(t("browser.handBack")));
    assert.ok(texts.held.includes(t("feed.sendIt")));
    assert.ok(!texts.maybeSent.includes(t("feed.sendIt")));
  });
}
