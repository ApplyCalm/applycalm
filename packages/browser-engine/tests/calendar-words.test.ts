import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowWords, isAside, marksSay } from "../src/calendar-words.ts";

const waysOf = (label: string) => arrowWords(label)?.ways;
const ways = (marks: string) => marksSay(marks)?.ways;

void test("the words of an arrow are known in each language, and say one way", () => {
  for (const label of [
    "Next Month",
    "Go to the Next Month",
    "Move forward to switch to the next month.",
    "chevron_right Next month",
    "التالي>",
    "الشهر القادم",
    "الانتقال إلى الشهر التالي",
    "Vor>",
    "Nächster Monat",
    "Mois suivant",
    "Mes siguiente",
    "Sig>",
    "Próximo mês",
    "Następny miesiąc",
    "Следующий месяц",
    "Sonraki ay",
    "ماه بعد",
    "החודש הבא",
    "अगला महीना",
    "下个月",
    "次の月",
    "다음 달",
    "เดือนถัดไป",
    "Tháng sau",
    "Luna următoare",
  ])
    assert.deepEqual(waysOf(label), ["next"], label);
  for (const label of [
    "Previous Month",
    "<السابق",
    "<Zurück",
    "Vorheriger Monat",
    "Mois précédent",
    "<Ant",
    "Poprzedni miesiąc",
    "Предыдущий месяц",
    "Önceki ay",
    "上月",
    "이전 달",
    "เดือนก่อนหน้า",
  ])
    assert.deepEqual(waysOf(label), ["previous"], label);
});

void test("one word that is no arrow's leaves nothing of a name, known or not", () => {
  for (const label of [
    "Submit chevron_right",
    "Apply to Acme",
    "تقديم إلى Acme",
    "Finalize",
    "Weiter zur Zahlung",
    "Weiter",
    "Continue",
    "Save and next",
    "حفظ والتالي",
    "Next step",
    "Next page",
    "Next 7 days",
    "Nächster Abschnitt",
    "次のページ",
    "提交",
    "Glorp next",
  ])
    assert.equal(arrowWords(label), undefined, label);
  // No words say nothing, and a year is more than a month.
  assert.deepEqual(arrowWords(" › "), { ways: [], month: false, longer: false });
  assert.equal(arrowWords("Next year")?.longer, true);
  // "Next" and "previous" in the feminine go with a year, a step or a page, and never with a month,
  // which is masculine. So they are known, and say that they turn more than a month.
  for (const [label, way] of [
    ["السنة التالية", "next"],
    ["السنة القادمة", "next"],
    ["المقبلة", "next"],
    ["السنة السابقة", "previous"],
    ["الماضية", "previous"],
  ] as const)
    assert.deepEqual(arrowWords(label), { ways: [way], month: false, longer: true }, label);
  assert.equal(arrowWords("الخطوة التالية"), undefined);
  assert.deepEqual(waysOf("Previous and next"), undefined);
  assert.deepEqual(waysOf("Previous next"), ["next", "previous"]);
});

void test("the marks of a page say a way in the words of its code", () => {
  assert.deepEqual(ways("flatpickr-next-month"), ["next"]);
  assert.deepEqual(ways("react-datepicker__navigation--previous"), ["previous"]);
  assert.deepEqual(ways("ui-datepicker-prev ui-corner-all prev click"), ["previous"]);
  assert.deepEqual(ways("calNextMonth"), ["next"]);
  assert.deepEqual(ways("prev next"), ["next", "previous"]);
  assert.deepEqual(ways("arrow-right chevron"), []);
  assert.equal(marksSay("picker-super-next-btn")?.longer, true);
  assert.equal(marksSay("next-year")?.longer, true);
  // The styles of a page say nothing of a press.
  const styles =
    "inline-flex items-center justify-center rounded-md transition-colors disabled:pointer-events-none border-input hover:bg-accent absolute right-1 rdp-button_next";
  assert.deepEqual(ways(styles), ["next"]);
});

void test("marks that send, save, pay or go a step on are no arrow's", () => {
  for (const marks of [
    "submit-next",
    "save-and-next",
    "next-step",
    "next-page",
    "nextQuestion",
    "pay-next",
    "apply next",
    "form-next",
    "next continue",
    "checkout__next",
    "wizard-next",
  ])
    assert.equal(marksSay(marks), undefined, marks);
});

void test("a calendar's other buttons are for today, or empty or close it", () => {
  for (const label of ["Today", "Clear", "مسح", "Close"]) assert.equal(isAside(label), true, label);
  // Its marks say nothing for a button, as one marked "close" may send.
  for (const label of ["Next", "Done", "Submit", "Close and submit", ""])
    assert.equal(isAside(label), false, label);
});
