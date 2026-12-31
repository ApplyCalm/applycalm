// What the phone says about being away from home, by the ways it has to its computer.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import { awayWords } from "../../src/screens/away-words.ts";
import { wordsIn } from "../../src/words.ts";

for (const [language, choice] of [
  ["en", "Away from home"],
  ["ar", "«خارج المنزل»"],
] as const) {
  const { t }: { readonly t: TFunction } = wordsIn(language);
  const said = (server: boolean, canMeet: boolean, tooOld = false) => {
    const { help, short, howTo } = awayWords(t, { server, canMeet, tooOld });
    return [help, short, howTo];
  };

  void test(`in ${language}, a build that knows no server names Tailscale`, () => {
    for (const text of said(false, false)) assert.match(text, /Tailscale/u);
  });

  void test(`in ${language}, a phone with no key for the server is told how it gets one`, () => {
    const [help, short, howTo] = said(true, false);
    assert.ok(help?.includes(choice) === true && howTo?.includes(choice) === true);
    assert.ok(short?.includes("Tailscale") === false);
  });

  void test(`in ${language}, an app too old for the server is told to update`, () => {
    for (const text of said(true, true, true)) assert.match(text, /[Uu]pdate|حدّث/u);
    for (const text of said(true, true)) assert.doesNotMatch(text, /[Uu]pdate|حدّث/u);
  });

  void test(`in ${language}, a phone that has one is not sent to Tailscale`, () => {
    for (const text of said(true, true)) assert.ok(!text.includes("Tailscale"), text);
  });
}
