// The texts of the lock screen's status, as the phone and its computer say them in each language.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { contentOf } from "@applycalm/core/phone-link/lock-screen";
import { LockScreenTexts, wordsFrom } from "@applycalm/core/phone-link/lock-screen-texts";
import { fitsLockScreen } from "@applycalm/server-contract/sent";
import { Schema } from "effect";
import { type Language, LANGUAGES } from "../../src/languages.ts";
import { lockScreenTexts } from "../../src/lock-screen/words.ts";
import { needTexts } from "../../src/screens/need-texts.ts";
import { wordsIn } from "../../src/words.ts";
import { ROW } from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { textsIn } from "./texts-in.ts";

const wordsOf = (language: "en" | "ar") => wordsFrom(language, textsIn(language));
const waits = (application: string) => ({ ...ROW, application, company: "Kestrel", role: "Baker" });

void test("one that waits is named, and what the agent works on beside it is said to be at work", () => {
  const atWork = [{ application: "8", company: null, role: null, working: true }] as const;
  const shown = contentOf({ waiting: [waits("7")], atWork }, wordsOf("en"));
  equal(shown?.heading, "Needs you: \u2068Kestrel\u2069");
  equal(shown?.old, "May be out of date. Tap to check.");
  deepEqual(
    shown?.rows.map(({ name, says }) => [name, says]),
    [
      ["Baker", "says question"],
      ["New application", "Working now"],
    ],
  );
});

void test("several are counted in the language of the app", () => {
  const five = ["1", "2", "3", "4", "5"].map(waits);
  const english = contentOf({ waiting: five }, wordsOf("en"));
  deepEqual([english?.heading, english?.more], ["5 applications need you", "2 more"]);
  const arabic = contentOf({ waiting: five.slice(0, 2) }, wordsOf("ar"));
  deepEqual([arabic?.heading, arabic?.fromRight], ["طلبان بانتظارك", true]);
  equal(english?.fromRight, false);
});

void test("every count reads as the app itself would say it", () => {
  for (const language of LANGUAGES) {
    const { t } = wordsIn(language);
    const { needs, works, more } = wordsOf(language);
    for (let count = 1; count <= 205; count += 1) {
      const n = String(count);
      equal(needs(count), t("lockScreen.needs", { count, n }));
      equal(works(count), t("lockScreen.works", { count, n }));
      equal(more(count), t("lockScreen.more", { count, n }));
    }
  }
});

void test("a computer takes the texts of each language", () => {
  for (const language of LANGUAGES) equal(Schema.is(LockScreenTexts)(textsIn(language)), true);
});

/** What stands there of `count` applications, each with the longest names of `letter`: of those that
 * wait, in the words `says`, and of those the agent works on. */
function longest(language: Language, letter: string, says: string, count: number) {
  const { t } = wordsIn(language);
  const words = wordsFrom(language, lockScreenTexts(language, t, needTexts(t)));
  const [company, role] = [letter.repeat(500), letter.repeat(500)];
  const numbers = Array.from({ length: count }, (_, at) => String(999_999_900 + at));
  const waiting = numbers.map((application) => ({ ...waits(application), company, role }));
  const atWork = numbers.map((application) => ({
    application,
    company,
    role,
    working: true as const,
  }));
  return [
    contentOf({ waiting }, { ...words, says: () => says }),
    contentOf({ waiting: [], atWork }, words),
  ];
}

void test("the longest a computer can say fits what Apple takes", () => {
  // As much as the computer takes of the drawing's own values.
  const looks = { looks: "x".repeat(588) };
  equal(JSON.stringify(looks).length, 600);
  // Letters that take the most room, by themselves or as they are written twice in quotes.
  const all = LANGUAGES.flatMap((language) =>
    ["م", "😀", '"', "\u0001"].flatMap((letter) =>
      Object.values(needTexts(wordsIn(language).t)).flatMap((says) =>
        [1, 40].flatMap((count) => longest(language, letter, says, count)),
      ),
    ),
  );
  for (const content of all) equal(fitsLockScreen(JSON.stringify({ ...content, ...looks })), true);
});
