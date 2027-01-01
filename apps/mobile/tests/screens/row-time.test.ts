// The time at the end of a row, by the computer's clock.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TFunction } from "i18next";
import { changedTime, waitingTime } from "../../src/screens/row-time.ts";
import { wordsIn } from "../../src/words.ts";

const { t }: { readonly t: TFunction } = wordsIn("en");
const now = new Date(2026, 11, 28, 9).getTime();
const at = new Date(now - 4 * 60_000).toISOString();
const plain = (text: string | undefined) => text?.replaceAll(/[\u2066-\u2069]/g, "");

void test("a row says shortly how long ago it was, and a screen reader hears what it was", () => {
  const [waits, changed] = [waitingTime, changedTime].map((time) =>
    time(t, { at, now, language: "en" }),
  );
  assert.equal(plain(waits?.short), plain(changed?.short));
  assert.match(plain(waits?.short) ?? "", /^4 min/);
  assert.notEqual(waits?.spoken, changed?.spoken);
  assert.match(plain(waits?.spoken) ?? "", /4 minutes/);
});

void test("a row says no time where one of the two is not known", () => {
  assert.equal(waitingTime(t, { at: undefined, now, language: "en" }), undefined);
  assert.equal(changedTime(t, { at, now: undefined, language: "en" }), undefined);
});
