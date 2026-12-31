// The words of the lock screen's status, with the counts and the direction of each language.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { contentOf } from "@applycalm/core/phone-link/lock-screen";
import { lockScreenWords } from "../../src/lock-screen/words.ts";
import { wordsIn } from "../../src/words.ts";
import { ROW } from "../link/phone-here.ts";

const wordsOf = (language: "en" | "ar") =>
  lockScreenWords(language, wordsIn(language).t, ({ kind }) => `says ${kind}`);
const waits = (application: string) => ({ ...ROW, application, company: "Kestrel", role: "Baker" });

void test("one that waits is named, and what the agent works on beside it is said to be at work", () => {
  const atWork = [{ application: "8", company: null, role: null, working: true }] as const;
  const shown = contentOf({ waiting: [waits("7")], atWork }, wordsOf("en"));
  equal(shown?.heading, "Needs you: \u2068Kestrel\u2069");
  equal(shown?.old, "May be out of date. Tap to check.");
  deepEqual(
    shown?.rows.map(({ name, says }) => [name, says]),
    [
      ["Baker", `says ${ROW.kind}`],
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
