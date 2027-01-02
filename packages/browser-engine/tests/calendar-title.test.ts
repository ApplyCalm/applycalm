import assert from "node:assert/strict";
import { test } from "node:test";
import { saysTitle, titled as read, titleIn } from "../src/calendar-title.ts";

/** The month and the year a title says over so many days. */
const titled = (said: string, days: number) => {
  const title = read(said, days);
  return title && { year: title.year, month: title.month };
};

void test("a title says one month and one year, in words or in numbers", () => {
  const december = { year: 2026, month: 12 };
  for (const said of [
    "December 2026",
    "Dec 2026",
    "December, 2026",
    "2026年12月",
    "2026 十二月",
    "12/2026",
    "Tháng 12 năm 2026",
    "ديسمبر 2026",
    "كانون الأول ٢٠٢٦",
    "كانون الأول / ديسمبر 2026",
    "diciembre de 2026",
    "grudzień 2026 r.",
    "Aralık 2026",
    "2026. december",
  ])
    assert.deepEqual(titled(said, 31), december, said);
  assert.deepEqual(titled("كانون الثاني ٢٠٢٧", 31), { year: 2027, month: 1 });
  assert.deepEqual(titled("تشرين أول 2026", 31), { year: 2026, month: 10 });
});

void test("a title of a Hijri, a Persian or a Buddhist calendar counts as its page does", () => {
  assert.deepEqual(titled("رجب ١٤٤٨", 30), { year: 1448, month: 7 });
  assert.deepEqual(titled("ربيع الأول 1448 هـ", 30), { year: 1448, month: 3 });
  assert.deepEqual(titled("ربيع الآخر 1448 هـ", 29), { year: 1448, month: 4 });
  assert.deepEqual(titled("ذو الحجة 1448", 29), { year: 1448, month: 12 });
  assert.deepEqual(titled("Ramadan 1448", 30), { year: 1448, month: 9 });
  assert.deepEqual(titled("شهریور ۱۴۰۵", 31), { year: 1405, month: 6 });
  assert.deepEqual(titled("ธันวาคม 2569", 31), { year: 2569, month: 12 });
});

void test("what may be a day, a sentence or two months is no title", () => {
  for (const said of [
    "",
    "2026",
    "December",
    "2 January 2027",
    "Mon, 4 Jan 2027",
    "December 2026 January 2027",
    "December January 2027",
    "Month 14 2026",
    "Glorp 2026",
    // The days of a week in Spanish, whose Tuesday reads as "March".
    "glorp 2026 lun mar mié jue vie sáb dom",
    "Available from December 2026",
    "1 2 3 4 5 6 7",
  ])
    assert.equal(titled(said, 31), undefined, said);
});

void test("a name that is another month in another language is told by the month's days", () => {
  // October in Croatian, and November in Polish and Czech.
  assert.deepEqual(titled("Listopad 2026", 31), { year: 2026, month: 10 });
  assert.deepEqual(titled("Listopad 2026", 30), { year: 2026, month: 11 });
  // August in Czech and July in Croatian, each with 31 days.
  assert.equal(titled("Srp 2026", 31), undefined);
});

void test("a title says nothing while the days drawn are another month's", () => {
  assert.deepEqual(titled("February 2027", 28), { year: 2027, month: 2 });
  // The days of January still stand there.
  assert.equal(titled("February 2027", 31), undefined);
  assert.equal(titled("فبراير 2028", 28), undefined);
  // Months in numbers may be another calendar's, as the Ethiopian one counts in near years.
  assert.deepEqual(titled("2/2019", 30), { year: 2019, month: 2 });
});

void test("a month is one of our calendar when it has the days that month has", () => {
  assert.equal(read("December 2026", 31)?.ours, true);
  assert.equal(read("2026年12月", 31)?.ours, true);
  // An Ethiopian month, a Hijri one and a Thai year.
  assert.equal(read("2/2019", 30)?.ours, false);
  assert.equal(read("رجب 1448", 30)?.ours, false);
  assert.equal(read("ธันวาคม 2569", 31)?.ours, false);
});

void test("the title is the smallest part that says one, and two that differ say nothing", () => {
  const head = ["2026", "December 2026", "‹ December 2026 ›"];
  assert.deepEqual(titleIn([head], 31), {
    title: { year: 2026, month: 12, ours: true },
    places: [[0, 1]],
  });
  // The same once more, as a line for a screen reader, and a part that tells of today.
  const live = ["December 2026"];
  const today = ["Today: 2 January 2027"];
  assert.deepEqual(titleIn([head, today, live], 31)?.places, [
    [0, 1],
    [2, 0],
  ]);
  // A month that slides in beside the one that leaves.
  assert.equal(titleIn([head, ["January 2027"]], 31), undefined);
  assert.equal(titleIn([["2026", "Su Mo 2026"]], 31), undefined);
});

void test("a title and the parts of one hold nothing else", () => {
  for (const said of [
    "December 2026",
    "December",
    "2026",
    "ديسمبر ٢٠٢٦",
    "2026年12月",
    "de mayo de 2026",
  ])
    assert.equal(saysTitle(said), true, said);
  for (const said of [
    "",
    "Save",
    "Send December 2026",
    "2 January 2027",
    "12",
    "2026 2027",
    "Apply 2026",
  ])
    assert.equal(saysTitle(said), false, said);
});
