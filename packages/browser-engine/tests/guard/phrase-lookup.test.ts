import assert from "node:assert/strict";
import { test } from "node:test";

import { fold } from "../../src/guard/fold.ts";
import { type Lead, lookupOf, type Place } from "../../src/guard/phrase-lookup.ts";

const at =
  (place: Place) =>
  ({ text }: { readonly text: string }): Lead => ({ place, letters: text });
const listed = (...texts: readonly string[]) => texts.map((text) => ({ text }));
const found = (place: Place, text: string, ...texts: readonly string[]) =>
  lookupOf(listed(...texts), at(place))(fold(text)).map((item) => item.text);

void test("a phrase is found where its first letters stand", () => {
  assert.deepEqual(found("word", "Your pass number", "pas", "ass", "number", "nothing"), [
    "pas",
    "number",
  ]);
  assert.deepEqual(found("inside", "Reisepassnummer", "pass", "nummer", "karte"), [
    "pass",
    "nummer",
  ]);
  assert.deepEqual(found("run", "送 信する", "送信", "応募"), ["送信"]);
});

void test("a phrase of one letter, or whose first word is one, is found too", () => {
  assert.deepEqual(found("word", "S'inscrire", "s inscrire", "s", "i"), ["s inscrire", "s", "i"]);
  assert.deepEqual(found("run", "次へ", "へ"), ["へ"]);
});

void test("a phrase is found in a word whose signs are taken out of it", () => {
  assert.deepEqual(found("word", "I.B.A.N.", "iban"), ["iban"]);
});

void test("what is found keeps the order of its list", () => {
  assert.deepEqual(found("word", "one два three", "three", "два", "one"), ["three", "два", "one"]);
});

void test("nothing is made ready before a text needs it, and another script's not for Latin letters", () => {
  const ready: string[] = [];
  const near = lookupOf(listed("pass", "паспорт", "旅券"), (item) => {
    ready.push(item.text);
    return at("word")(item);
  });
  assert.deepEqual(ready, []);
  near(fold("First name"));
  assert.deepEqual(ready, ["pass"]);
  near(fold("Last name"));
  assert.deepEqual(ready, ["pass"]);
  assert.deepEqual(near(fold("Мой паспорт")), listed("паспорт"));
  assert.deepEqual(ready, ["pass", "паспорт", "旅券"]);
});

void test("a phrase in a run of letters is found in a short list and in a long one", () => {
  const more = ["ab", "cd", "ef", "gh", "ij", "kl", "mn", "op"];
  assert.deepEqual(found("run", "my c v", "cv", "vc"), ["cv"]);
  assert.deepEqual(found("run", "my c v", ...more, "cv", "vc"), ["cv"]);
});

void test("a text of more words than are kept is read as any other", () => {
  const near = lookupOf(listed("pass", "w7"), at("word"));
  const many = Array.from({ length: 1200 }, (_, nth) => `w${nth}`).join(" ");
  const long = "passport".repeat(10);
  for (const text of [many, `${many} ${long}`, many]) {
    const held = text === many ? ["w7"] : ["pass", "w7"];
    assert.deepEqual(near(fold(text)), listed(...held));
  }
  assert.deepEqual(near(fold(long)), listed("pass"));
});
