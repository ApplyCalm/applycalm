// What the phone says about being away from home, by the ways it has to its computer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Schema } from "effect";
import type { TFunction } from "i18next";
import { awayWords, tailscaleSteps } from "../../src/screens/away-words.ts";
import { wordsIn } from "../../src/words.ts";

/** What the computer's Settings says in its guide. */
function desktopGuide(language: "en" | "ar") {
  const file = join(import.meta.dirname, "../../../desktop/locales", language, "app.json");
  const words: unknown = JSON.parse(readFileSync(file, "utf8"));
  const { settings } = Schema.decodeUnknownSync(Guide)(words);
  return settings.phones.guide;
}
const Guide = Schema.Struct({
  settings: Schema.Struct({
    phones: Schema.Struct({
      guide: Schema.Struct({
        open: Schema.String,
        home: Schema.Struct({ addAgain: Schema.String }),
      }),
    }),
  }),
});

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

  void test(`in ${language}, a text that sends the person to Tailscale stands over its steps, and no other does`, () => {
    for (const [server, canMeet, tooOld] of [
      [false, false, false],
      [true, false, false],
      [true, true, false],
      [true, false, true],
    ] as const) {
      const { help, howTo, steps } = awayWords(t, { server, canMeet, tooOld });
      const named = (
        [
          ["help", help],
          ["howTo", howTo],
        ] as const
      ).filter(([, text]) => text.includes("Tailscale"));
      assert.deepEqual(
        steps,
        named.map(([at]) => at),
      );
    }
  });

  void test(`in ${language}, the steps go as the computer's guide does, and name its button as it reads there`, () => {
    const steps = tailscaleSteps(t);
    assert.deepEqual(
      steps.map(({ step }) => step),
      ["computer", "home", "phone", "try"],
    );
    const [computer] = steps;
    assert.ok(computer?.words.includes(desktopGuide(language).open) === true, computer?.words);
  });

  void test(`in ${language}, the last step names a place that each page with the steps has, and its word`, () => {
    const words = tailscaleSteps(t).find(({ step }) => step === "try")?.words ?? "";
    for (const named of [t("settings.title"), t("settings.open")])
      assert.ok(words.includes(named), `${named}: ${words}`);
  });

  void test(`in ${language}, the computer names the button that forgets it as this app has it`, () => {
    const { addAgain } = desktopGuide(language).home;
    assert.ok(addAgain.includes(t("settings.forget")), addAgain);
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
