// The words a phone hands its computer for the lock screen, as the computer then says them.
import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { contentOf } from "../../src/phone-link/lock-screen.ts";
import { LockScreenTexts, wordsFrom } from "../../src/phone-link/lock-screen-texts.ts";

const ARABIC = {
  fromRight: true,
  newApplication: "طلب جديد",
  working: "قيد العمل",
  old: "قد يكون قديمًا",
  needsName: "بانتظارك: {{name}}",
  worksName: "العمل على {{name}}",
  needs: {
    one: "طلب واحد",
    two: "طلبان",
    few: "{{n}} طلبات",
    many: "{{n}} طلبًا",
    other: "{{n}} طلب",
  },
  works: { other: "العمل على {{n}}" },
  more: { other: "+{{n}}" },
  says: { question: "أجب عن سؤال" },
};
const waits = (application: string, company = "Kestrel") =>
  ({ application, company, role: "Baker", kind: "question", key: "turn 1" }) as const;

void test("a count takes the form that its language has for it", () => {
  const { needs, more } = wordsFrom("ar", ARABIC);
  deepEqual([1, 2, 3, 11, 100].map(needs), ["طلب واحد", "طلبان", "3 طلبات", "11 طلبًا", "100 طلب"]);
  // One form stands for all of them where the phone has no other.
  equal(more(3), "+3");
});

void test("the name of an application is said as it is, whatever it holds", () => {
  const { needsName, worksName } = wordsFrom("ar", ARABIC);
  equal(needsName("$& {{name}} $1"), "بانتظارك: $& {{name}} $1");
  equal(worksName("Kestrel"), "العمل على Kestrel");
});

void test("what waits is named in the phone's words, and left out where it has none for it", () => {
  const { form: _form, ...known } = { ...ARABIC.says, form: "" };
  const words = wordsFrom("ar", { ...ARABIC, says: known });
  const waiting = [waits("1"), { ...waits("2", "Merlin"), kind: "form" as const }];
  deepEqual(
    contentOf({ waiting }, words)?.rows.map(({ name, says }) => [name, says]),
    [
      ["Kestrel", "أجب عن سؤال"],
      ["Merlin", undefined],
    ],
  );
});

void test("a phone hands over short texts alone, each with the place of what it names", () => {
  const takes = Schema.is(LockScreenTexts);
  equal(takes(ARABIC), true);
  equal(takes({ ...ARABIC, needsName: "بانتظارك" }), false);
  equal(takes({ ...ARABIC, old: "a".repeat(121) }), false);
  equal(takes({ ...ARABIC, more: { few: "{{n}}" } }), false);
});
