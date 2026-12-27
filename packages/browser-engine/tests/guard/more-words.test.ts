// The names of the controls that show more of a list, in every language the guard has words for.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { isPager, showsMore } from "../../src/guard/more-names.ts";
import { MORE_WORDS } from "../../src/guard/more-words.ts";
import { oddOnAButton } from "../../src/guard/odd.ts";
import { isRefused } from "../../src/guard/step-words.ts";

void test("English, Arabic and every language of the guard's lists but one has its words", () => {
  const listed = LANGUAGES.map(({ language }) => language);
  // The guard takes its "ə" for a phonetic letter, which it refuses on every button.
  assert.equal(oddOnAButton("növbəti səhifə"), true);
  const all = ["English", "Arabic", ...listed.filter((language) => language !== "Azerbaijani")];
  assert.deepEqual(MORE_WORDS.map(({ language }) => language).toSorted(), all.toSorted());
});

void test("each listed name counts as it is written, and in capitals", () => {
  for (const { language, more, next, page, pager } of MORE_WORDS) {
    for (const name of phrasesOf(more))
      for (const written of [name, name.toUpperCase(), `${name}…`])
        assert.equal(showsMore(written, false), true, `${language}: ${written}`);
    for (const name of [...phrasesOf(next), ...phrasesOf(page).map((one) => `${one} 2`)]) {
      assert.equal(showsMore(name, true), true, `${language}: ${name}`);
      assert.equal(showsMore(`${name} x`, true), false, `${language}: ${name} x`);
    }
    for (const name of phrasesOf(pager)) assert.equal(isPager(name), true, `${language}: ${name}`);
  }
});

void test("no listed name sends, signs in, agrees, pays or names a file in any language", () => {
  const wrong = MORE_WORDS.flatMap(({ language, more, next, page }) =>
    [more, next, page]
      .flatMap(phrasesOf)
      .filter((name) => isRefused(name) || oddOnAButton(name))
      .map((name) => `${language}: ${name}`),
  );
  assert.deepEqual(wrong, []);
});

void test("no word that sends, saves or ends in a language's own list is one that shows more", () => {
  const wrong = LANGUAGES.flatMap(({ language, sends, saves, refuses, files, applications }) =>
    [sends, saves, refuses, files, applications]
      .flatMap(phrasesOf)
      .map((phrase) => phrase.replaceAll(/[=*]/g, ""))
      .filter((name) => showsMore(name, true))
      .map((name) => `${language}: ${name}`),
  );
  assert.deepEqual(wrong, []);
});

void test("a long name is read at once", () => {
  assert.equal(showsMore("load more ".repeat(20_000), true), false);
});
