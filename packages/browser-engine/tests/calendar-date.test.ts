import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askedDay,
  heldIn,
  holdsNumber,
  monthIn,
  monthsIn,
  monthValue,
  numberOf,
  showsDay,
  yearAndMonth,
} from "../src/calendar-date.ts";

const run = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, at) => String(from + at));
const list = (value: string, options: readonly (readonly [string, string])[]) => ({
  value,
  options: options.map(([one, words]) => ({ value: one, words })),
});
const listed = (words: string) => words.split(" ").map((one, at) => [String(at), one] as const);
const MONTHS = run(0, 11).map((value) => [value, `Month ${value}`] as const);

void test("a day is asked for as year-month-day, in digits of any script", () => {
  assert.deepEqual(askedDay(" 2027-03-09 "), { year: 2027, month: 3, day: 9 });
  assert.deepEqual(askedDay("۱۴۰۵-۰۶-۰۱"), { year: 1405, month: 6, day: 1 });
  for (const other of ["09/03/2027", "2027-03", "2027-14-01", "2027-03-33", "2027-00-01", "soon"])
    assert.equal(askedDay(other), undefined, other);
});

void test("a month is the one run of days from 1 to its end, with other months around it", () => {
  assert.deepEqual(monthIn([...run(27, 31), ...run(1, 30), ...run(1, 7)]), { at: 5, days: 30 });
  assert.deepEqual(monthIn(["۱", "۲", ...run(3, 31)]), { at: 0, days: 31 });
  assert.equal(monthIn([...run(1, 30), ...run(1, 31)]), undefined);
  assert.equal(monthIn(run(1, 27)), undefined);
  assert.equal(monthIn(run(1, 33)), undefined);
});

void test("each month of a calendar that shows two counts, with the days around them", () => {
  const two = [...run(1, 31), ...run(1, 13), "31", ...run(1, 28), ...run(1, 13)];
  assert.deepEqual(monthsIn(two), [
    { at: 0, days: 31 },
    { at: 45, days: 28 },
  ]);
  assert.deepEqual(monthsIn(run(1, 27)), []);
});

void test("a calendar has one year and one month, and nothing else that could be either", () => {
  const month = list("2", MONTHS);
  const years = list("2027", [
    ["2026", "2026"],
    ["2027", "2027"],
  ]);
  assert.deepEqual(yearAndMonth([month, { value: "2027" }]), { year: 1, month: 0 });
  assert.deepEqual(yearAndMonth([years, month]), { year: 0, month: 1 });
  assert.equal(yearAndMonth([years, { value: "2027" }, month]), undefined);
  assert.equal(yearAndMonth([years]), undefined);
  assert.equal(yearAndMonth([month, month, years]), undefined);
  assert.equal(yearAndMonth([month, { value: "", options: [] }]), undefined);
  // Its words count the years another way than its values, so either may be the one asked for.
  assert.equal(yearAndMonth([month, list("2026", [["2026", "۱۴۰۵"]])]), undefined);
});

void test("a month is counted from 0 or from 1, as its list does, or known by its English name", () => {
  assert.equal(monthValue(list("0", MONTHS), 3), "2");
  const fromOne = run(1, 12).map((value) => [value, value] as const);
  assert.equal(monthValue(list("1", fromOne), 3), "3");
  assert.equal(
    monthValue(
      list("5", [
        ["5", "June"],
        ["6", "July"],
      ]),
      7,
    ),
    "6",
  );
  assert.equal(
    monthValue(
      list("5", [
        ["5", "Juni"],
        ["6", "Juli"],
      ]),
      7,
    ),
    undefined,
  );
  assert.equal(monthValue(list("0", MONTHS), 13), undefined);
  // A first option that is no month does not shift the others.
  const named = [
    ["0", "Month"],
    ["1", "January"],
    ["2", "February"],
    ["3", "March"],
  ] as const;
  assert.equal(monthValue(list("0", named), 3), "3");
  assert.equal(monthValue(list("0", [["0", "Mah"], ...fromOne]), 3), undefined);
  // English writes them short too, and other languages share some of the names.
  const short = listed("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec");
  assert.equal(monthValue(list("0", short), 3), "2");
  assert.equal(monthValue(list("5", short.slice(5)), 7), "6");
  const german =
    "Januar Februar März April Mai Juni Juli August September Oktober November Dezember";
  assert.equal(monthValue(list("0", listed(german)), 3), "2");
  // Two names that tell of another first month prove nothing.
  assert.equal(
    monthValue(
      list("1", [
        ["1", "April"],
        ["2", "January"],
      ]),
      1,
    ),
    undefined,
  );
  // One year has thirteen months in the Ethiopian calendar.
  const thirteen = run(1, 13).map((value) => [value, value] as const);
  assert.equal(monthValue(list("1", thirteen), 13), "13");
  assert.deepEqual(yearAndMonth([list("1", thirteen), { value: "2019" }]), { year: 1, month: 0 });
  assert.equal(
    monthValue({ value: "6", options: [{ value: "5", words: "May", off: true }] }, 5),
    undefined,
  );
});

void test("a date and a partial month list recognise September in full or abbreviated", () => {
  const day = { year: 2027, month: 9, day: 9 };
  for (const month of ["September", "Sept.", "Sep"]) {
    assert.equal(showsDay(`9 ${month} 2027`, day), "yes");
    assert.equal(showsDay(`9 ${month} 2027`, { ...day, month: 3 }), "no");
    assert.equal(monthValue(list("8", [["8", month]]), 9), "8");
  }
});

void test("a list shows the words of the option it holds, and a box what it holds", () => {
  assert.deepEqual(heldIn(list("8", [["8", "Sept."]])), { value: "8", words: "Sept." });
  assert.deepEqual(heldIn({ value: "2027" }), { value: "2027", words: "2027" });
});

void test("numbers are the same in any script and with zeros before them", () => {
  assert.equal(numberOf("٠٩"), 9);
  assert.ok(Number.isNaN(numberOf("9th")));
  assert.equal(holdsNumber({ value: "۰۶" }, "6"), true);
  assert.equal(holdsNumber({ value: "7" }, "6"), false);
});

void test("a box shows the day in any order, with the month in words or a short year", () => {
  const day = { year: 2027, month: 3, day: 9 };
  const same = ["2027-03-09", "9 March 2027", "Mar 9, 2027", "2027年3月9日", "2027-03-09T00:00"];
  for (const shown of same) assert.equal(showsDay(shown, day), "yes", shown);
  // The third of September reads so too.
  for (const shown of ["09/03/2027", "3/9/27", "09.03.2027", "09.03.27 08:30"])
    assert.equal(showsDay(shown, day), "swapped", shown);
  assert.equal(showsDay("2027.03.09", day), "yes");
  assert.equal(showsDay("19/03/2027", { ...day, day: 19 }), "yes");
  for (const shown of ["9 مارس 2027", "9 آذار 2027", "9 de marzo de 2027", "9 mar 2027"])
    assert.equal(showsDay(shown, day), "yes", shown);
  // A word that no language is known for may be a month's, or a weekday's beside one.
  for (const shown of ["9 glorp 2027", "mar 9 glorp 2027", "Tue 9, 2027", "Mar glorp 9, 2027"])
    assert.equal(showsDay(shown, day), "unnamed", shown);
  assert.equal(showsDay("martes, 9 de marzo de 2027", day), "yes");
  assert.equal(showsDay("Tue, March 9th, 2027 12:00 PM", day), "yes");
  const others = ["", "2027-03-10", "2027-04-09", "10 March 2027", "2026-03-09"];
  const hours = ["March 10, 2027 09:00", "Mar 09/04/2027"];
  const months = ["9 April 2027", "2027年4月9日", "2027-04-09T00:00", "2027-09-03"];
  // Tuesday the ninth of April in Spanish, whose word for the weekday reads as "March".
  const named = [
    "mar, 9 abr 2027",
    "9 أبريل 2027",
    "9 نيسان 2027",
    "9 Nisan 2027",
    "9 kwietnia 2027",
  ];
  const unknown = ["Glorp, 9 April 2027", "9 mar 2026"];
  for (const shown of [...others, ...hours, ...months, ...named, ...unknown])
    assert.equal(showsDay(shown, day), "no", shown);
  assert.equal(showsDay("۱۴۰۵/۰۶/۰۱", { year: 1405, month: 6, day: 1 }), "yes");
  // The ninth of Ramadan, and of the month before it.
  assert.equal(showsDay("٩ رمضان ١٤٤٨", { year: 1448, month: 9, day: 9 }), "yes");
  assert.equal(showsDay("٩ شعبان ١٤٤٨", { year: 1448, month: 9, day: 9 }), "no");
  // October in Croatian and November in Polish, so the calendar decides, and it is no September.
  assert.equal(showsDay("9 listopada 2027", { ...day, month: 10 }), "unnamed");
  assert.equal(showsDay("9 listopada 2027", { ...day, month: 11 }), "unnamed");
  assert.equal(showsDay("9 listopada 2027", { ...day, month: 9 }), "no");
  assert.equal(showsDay("15/05/2027 (Sat)", { year: 2015, month: 3, day: 5 }), "no");
  // The 27th of a year that ends in 27 needs both numbers.
  assert.equal(showsDay("03/27", { year: 2027, month: 3, day: 27 }), "no");
});

void test("the month is the word beside the day, also where a weekday's word is a month's", () => {
  for (const [shown, month, day] of [
    ["Sat, Mar 6, 2027", 3, 6],
    // As `Date.toDateString()` writes it.
    ["Sat Mar 06 2027", 3, 6],
    ["lun, 9 mar 2027", 3, 9],
    ["Sen, 3 Mei 2027", 5, 3],
    ["Paz, 7 Mar 2027", 3, 7],
    ["6 Mar 2027 (Sat)", 3, 6],
    ["2027 Mar 6, Sat", 3, 6],
    ["mar, 9 abr 2027", 4, 9],
  ] as const) {
    assert.equal(showsDay(shown, { year: 2027, month, day }), "yes", shown);
    for (let other = 1; other <= 12; other += 1)
      if (other !== month)
        assert.equal(showsDay(shown, { year: 2027, month: other, day }), "no", shown);
  }
  assert.equal(showsDay("9 mar 2026", { year: 2027, month: 3, day: 9 }), "no");
});

void test("a box that surely names another month holds a wrong day, wherever the word stands", () => {
  const day = { year: 2027, month: 3, day: 9 };
  for (const shown of ["April the 9th, 2027", "April glorp 9, 2027", "9 glorp 2027 April"])
    assert.equal(showsDay(shown, day), "no", shown);
  // Small words stand between a month and its day, and say nothing of either.
  for (const shown of ["March the 9th, 2027", "the 9th of March, 2027", "9 del marzo del 2027"])
    assert.equal(showsDay(shown, day), "yes", shown);
  // The sixth of April with its weekday after the month, which reads as "March" in Spanish.
  assert.equal(showsDay("abril mar 6 2027", { ...day, day: 6 }), "no");
  assert.equal(showsDay("abril mar 6 2027", { year: 2027, month: 4, day: 6 }), "unnamed");
  assert.equal(showsDay("abril mar 6 2027", { year: 2027, month: 5, day: 6 }), "no");
  // The same beside a date in numbers.
  for (const shown of ["2027-03-09 (April)", "09/03/2027 April", "Apr: 9.3.2027"])
    assert.equal(showsDay(shown, day), "no", shown);
  for (const shown of ["2027-03-09 (March)", "2027-03-09 (Tue)", "mar 2027-03-09"])
    assert.equal(showsDay(shown, day), "yes", shown);
  assert.equal(showsDay("Tue, 09/03/2027", day), "swapped");
  // "Mar" may be Tuesday, so it is no month for sure.
  assert.equal(showsDay("mar 9 glorp 2027", { ...day, month: 4 }), "unnamed");
});
