// What the card of a stopped run says to do next, for the stops that Try again alone does not mend.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { limitWords, stepsAfter } from "../../../src/screens/application/next-step.ts";
import { wordsIn } from "../../../src/words.ts";

const NOW = new Date(2026, 11, 27, 9, 30).getTime();
const says = (resetsAt: Date | undefined, canRetry = true, language: "en" | "ar" = "en") =>
  limitWords(wordsIn(language).t, {
    resetsAt: resetsAt?.toISOString(),
    now: NOW,
    canRetry,
    language,
  });

void test("an agent that needs a link leads to the sheet for one, and trying again is no way on", () => {
  for (const reason of ["cliLink", "piLink", "tinyfishKey"])
    deepEqual(stepsAfter(reason), { link: "main" }, reason);
});

void test("a search that found nothing can run again, or start from a link", () => {
  for (const reason of ["openCodeSearch", "noPage", "noResults"])
    deepEqual(stepsAfter(reason), { link: "second" }, reason);
});

void test("an agent that is signed out says where to sign in, and a limit when it resets", () => {
  deepEqual(stepsAfter("signedOut"), { signIn: true });
  deepEqual(stepsAfter("cliSignedOut"), { signIn: true });
  deepEqual(stepsAfter("usageLimit"), { limit: true });
});

void test("another stop, or one this phone does not know, has no step of its own", () => {
  deepEqual(stepsAfter("stopped"), {});
  deepEqual(stepsAfter("fromLaterVersion"), {});
  deepEqual(stepsAfter(null), {});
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

void test("a limit with no time says that nobody knows it", () => {
  equal(
    says(undefined),
    "The agent didn’t say when it resets. Try again later, or choose another agent in ApplyCalm on your computer.",
  );
});
