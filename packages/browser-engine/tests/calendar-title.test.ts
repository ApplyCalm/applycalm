import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowsIn, type Beside, titled, titleIn, wayOf } from "../src/calendar-title.ts";

const part = (said: string, label = said, marks = "", outer: Partial<Beside["outer"]> = {}) => ({
  said,
  label,
  marks,
  outer: { label: "", marks: "", ...outer },
});
/** The way of a part with no words of its own, by its page's marks. */
const marked = (marks: string) => wayOf(part("", "", marks));
const labelled = (label: string, marks = "") => wayOf(part("", label, marks));
/** The way of a mark of its own inside a button. */
const inside = (label: string, marks = "") => wayOf(part("", "", "icon-next", { label, marks }));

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

void test("the parts around one title agree, and two that differ say nothing", () => {
  const title = part("December 2026");
  const around = [part("‹ December 2026 ›"), title, part("December"), part("Su")];
  assert.deepEqual(titleIn(around, 31), { year: 2026, month: 12 });
  // A month that slides in beside the one that leaves.
  assert.equal(titleIn([...around, part("January 2027")], 31), undefined);
  assert.equal(titleIn([part("Su")], 31), undefined);
});

void test("an arrow is told by the marks its page wrote, whatever library drew it", () => {
  assert.equal(marked("flatpickr-next-month"), "next");
  assert.equal(marked("flatpickr-prev-month"), "previous");
  assert.equal(marked("next"), "next");
  assert.equal(marked("air-datepicker-nav--action prev"), "previous");
  assert.equal(marked("react-datepicker__navigation react-datepicker__navigation--next"), "next");
  assert.equal(marked("calNextMonth"), "next");
  assert.equal(marked("picker-switch"), undefined);
  // Where it stands or points is no proof, as it turns round from right to left.
  assert.equal(marked("arrow-right"), undefined);
  assert.equal(wayOf(part("›")), undefined);
  assert.equal(wayOf(part("»", "»", "chevron")), undefined);
  assert.equal(wayOf(part("»", "»", "next")), "next");
});

void test("an arrow is told by its words in English and Arabic", () => {
  for (const label of [
    "Next",
    "Next month",
    "Go to the Next Month",
    "Move forward to switch to the next month.",
    "chevron_right Next month",
    "التالي>",
    "الشهر التالي",
    "الشهر القادم",
  ])
    assert.equal(labelled(label), "next", label);
  for (const label of [
    "Prev",
    "Previous Month",
    "<السابق",
    "الشهر السابق",
    "الانتقال إلى الشهر السابق",
  ])
    assert.equal(labelled(label), "previous", label);
});

void test("a label in another language needs the page's own mark beside it", () => {
  for (const label of [
    "Vor>",
    "Nächster Monat",
    "Suivant",
    "Sig>",
    "След>",
    "次>",
    "הבא>",
    "بعدی",
  ]) {
    assert.equal(labelled(label), undefined, label);
    assert.equal(labelled(label, "ui-datepicker-next ui-corner-all"), "next", label);
  }
  assert.equal(labelled("<Ant", "ui-datepicker-prev"), "previous");
});

void test("no part that sends, saves, goes a step on or turns a year is an arrow", () => {
  for (const label of [
    "Save and next",
    "Next and submit",
    "Next step",
    "Continue",
    "حفظ والتالي",
    "التالي وإرسال",
    "Speichern",
    "Weiter zur Bewerbung",
    "Enviar solicitud",
    "提交",
    "Next year",
    "السنة التالية",
    "Next 7 days",
  ])
    assert.equal(labelled(label, "next"), undefined, label);
  for (const marks of ["next-year", "picker-super-next-btn", "nextDecade", "prev next", "nav"])
    assert.equal(marked(marks), undefined, marks);
  // One thing says next and another previous.
  assert.equal(labelled("Previous", "next"), undefined);
  assert.equal(labelled("Previous and next"), undefined);
  // The button around a mark of its own says what the press does.
  assert.equal(inside("Next month"), "next");
  assert.equal(inside("Save"), undefined);
  assert.equal(inside("", "next-year"), undefined);
});

void test("the arrows one way are found by their place among the parts", () => {
  const parts = [part("", "", "prev"), part("December 2026"), part("Next"), part("", "", "next")];
  assert.deepEqual(arrowsIn(parts, "next"), [2, 3]);
  assert.deepEqual(arrowsIn(parts, "previous"), [0]);
});
