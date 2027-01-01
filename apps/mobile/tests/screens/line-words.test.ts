import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import ar from "../../locales/ar/app.json" with { type: "json" };
import en from "../../locales/en/app.json" with { type: "json" };
import { reasonOf, startOf } from "../../src/screens/line-words.ts";
import { wordsIn } from "../../src/words.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
type Says = Parameters<typeof reasonOf>[1]["says"];
const says = (one: Says) => reasonOf(t, { says: one }).replaceAll(/[\u2066-\u2069]/g, "");

void test("the words over Continue speak of the rows that wait for it, as others start without it", () => {
  for (const { line } of [en, ar])
    assert.ok(line.afterRestart.includes(line.notStarted), line.afterRestart);
  // A row also waits for it when the phone that had started it was removed, with the app open.
  assert.doesNotMatch(en.line.afterRestart, /closed/u);
  assert.doesNotMatch(ar.line.afterRestart, /أُغلق/u);
});

void test("a row says what its application waits for", () => {
  const name = "Kestrel Maps";
  assert.equal(says({ kind: "startsAfter", name }), "Starts after Kestrel Maps");
  assert.equal(says({ kind: "waitsForSite", name }), "Same website as Kestrel Maps");
  // Two at work at once are not named, as nobody knows which of them is over first.
  assert.equal(
    says({ kind: "waitsForSite", name: undefined }),
    "Same website as another one at work",
  );
  assert.equal(says({ kind: "place", place: 3, total: 5 }), "Place 3 of 5 in the line");
  const kinds = [
    "waits",
    "next",
    "waitsForRoom",
    "waitsForLimit",
    "waitsForSignIn",
    "notStarted",
  ] as const;
  assert.deepEqual(
    kinds.map((kind) => says({ kind })),
    [
      "Waits its turn",
      "Next to start",
      "Waits for room",
      "Waits for the limit to reset",
      "Waits for you to sign in to the AI on your computer",
      "Not started yet",
    ],
  );
});

void test("the button that starts a row says whether it starts now or comes first", () => {
  assert.equal(startOf(t, "now"), "Start now");
  assert.equal(startOf(t, "next"), "Start next");
  assert.equal(startOf(t, "front"), "Move to front");
});
