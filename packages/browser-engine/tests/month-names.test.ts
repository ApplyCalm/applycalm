// Compares the table of month names with the runtime's own, in each language the table holds.
import assert from "node:assert/strict";
import { test } from "node:test";
import { titled } from "../src/calendar-title.ts";
import { foldedWords } from "../src/guard/fold.ts";
import { MONTH_NAMES } from "../src/month-names.ts";

const LANGUAGES =
  "en ar ar-SY ar-MA ar-TN ar-SA fa fa-AF af am az be bg bn bs ca cs cy da de de-AT el es es-PE et eu fi fil fr ga gl gu ha he hi hr hu hy id is it ja ka kk km kn ko ku lb lo lt lv mk ml mn mr ms mt my nb ne nl nn or pa pl ps pt ro ru si sk sl so sq sr sr-Latn sv sw ta te th ti tk tr uk ur uz uz-Cyrl vi yo zh zh-Hant zu".split(
    " ",
  );
const CALENDARS = [
  ["gregory", LANGUAGES],
  ["islamic-umalqura", "ar en fa tr ur az bn ms id".split(" ")],
  ["persian", "fa fa-AF en ps".split(" ")],
] as const;
const STYLES = [
  { month: "long", year: "numeric" },
  { month: "short", year: "numeric" },
  { month: "long" },
  { month: "short" },
  { day: "numeric", month: "long" },
] as const;
const SHARED = new Map<string, number>();
for (const name of MONTH_NAMES.flatMap((names) => names.split("|")))
  SHARED.set(name, (SHARED.get(name) ?? 0) + 1);

const monthOf = (format: Intl.DateTimeFormat, day: Date) =>
  format.formatToParts(day).find(({ type }) => type === "month")?.value ?? "";

/** Each name of a month `language` writes that the table reads as another month or as none. */
function misread(calendar: string, language: string): readonly string[] {
  const tell = new Intl.DateTimeFormat("en-u-nu-latn", {
    calendar,
    month: "numeric",
    timeZone: "UTC",
  });
  const formats = STYLES.map(
    (style) => new Intl.DateTimeFormat(language, { ...style, calendar, timeZone: "UTC" }),
  );
  const days = Array.from({ length: 27 }, (_, at) => new Date(Date.UTC(2027, 0, 1 + at * 14)));
  return days.flatMap((day) =>
    formats.flatMap((format) => {
      const [name, month] = [monthOf(format, day), Number(monthOf(tell, day))];
      if (/\p{Nd}/u.test(name) || SHARED.get(foldedWords(name)) === 2) return [];
      return titled(`${name} 1448`, 30)?.month === month ? [] : [`${language} ${month} ${name}`];
    }),
  );
}

for (const [calendar, languages] of CALENDARS)
  void test(`the months of the ${calendar} calendar are read in each language that uses it`, () => {
    assert.deepEqual(
      languages.flatMap((language) => misread(calendar, language)),
      [],
    );
  });

void test("few names are two months, and each line holds one month", () => {
  const shared = [...SHARED].filter(([, lines]) => lines > 1).map(([name]) => name);
  assert.deepEqual(shared.toSorted(), ["lip", "lis", "listopad", "listopada", "meh", "srp"]);
  assert.equal(MONTH_NAMES.length, 12);
  for (const name of SHARED.keys()) assert.equal(foldedWords(name), name);
});
