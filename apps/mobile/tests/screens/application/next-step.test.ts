// What the card of a stopped run says to do next, for the stops that Try again alone does not mend.
import assert, { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { limitWords, needsCv, stepsAfter } from "../../../src/screens/application/next-step.ts";
import { wordsIn } from "../../../src/words.ts";

const NOW = new Date(2026, 11, 27, 9, 30).getTime();
const says = (resetsAt: Date | undefined, canRetry = true, language: "en" | "ar" = "en") =>
  limitWords(wordsIn(language).t, {
    resetsAt: resetsAt?.toISOString(),
    now: NOW,
    canRetry,
    language,
  });

void test("another stop, or one this phone does not know, has no step of its own", () => {
  deepEqual(stepsAfter("stopped"), {});
  deepEqual(stepsAfter("fromLaterVersion"), {});
  deepEqual(stepsAfter(null), {});
});

void test("a stop for want of a CV leads on to a new one", () => {
  deepEqual(stepsAfter("noCv"), { cv: true });
});

void test("once there is a CV, the stop asks for none", () => {
  deepEqual([undefined, [], [{ id: "4" }]].map(needsCv), [true, true, false]);
});

void test("a card that asks for a CV leaves the place to the button or the line under it", () => {
  // A computer that makes one from a file of this phone has a button there, and an older one a line.
  for (const { job } of [en, ar])
    for (const text of [job.why.noCv, job.fit.noneLeft, job.fit.pickedLast])
      assert.doesNotMatch(text, /computer|حاسوب/);
});

void test("a limit says when it resets: by the time today, and by the day after that", () => {
  const today = says(new Date(2026, 11, 27, 14, 5)).replaceAll("\u202f", " ");
  equal(
    today,
    "It resets today at 2:05 PM. Try again after that, or choose another agent in ApplyCalm on your computer.",
  );
  const later = says(new Date(2026, 11, 30, 8, 0)).replaceAll("\u202f", " ");
  equal(
    later,
    "It resets on December 30 at 8:00 AM. Try again after that, or choose another agent in ApplyCalm on your computer.",
  );
});

void test("a limit that has reset says to go on, by the button only where there is one", () => {
  const past = new Date(2026, 11, 27, 9);
  equal(says(past), "The limit has reset. Press Try again to go on.");
  equal(says(past, false), "The limit has reset. Go on in ApplyCalm on your computer.");
});

void test("a limit sends the person to the computer where the card has no Try again", () => {
  for (const at of [undefined, new Date(2026, 11, 27, 14, 5), new Date(2026, 11, 30, 8)]) {
    assert.doesNotMatch(says(at, false), /Try again/i);
    assert.match(says(at, false), /in ApplyCalm on your computer/);
  }
});

void test("a limit with no time says that nobody knows it", () => {
  equal(
    says(undefined),
    "The agent didn’t say when it resets. Try again later, or choose another agent in ApplyCalm on your computer.",
  );
});
