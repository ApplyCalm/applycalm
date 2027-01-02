import assert from "node:assert/strict";
import { test } from "node:test";
import { foldedWords } from "../src/guard/fold.ts";
import { MONTH_NAMES } from "../src/month-names.ts";

const at = (name: string) =>
  MONTH_NAMES.flatMap((names, month) =>
    names.split("|").includes(foldedWords(name)) ? [month + 1] : [],
  );

void test("a month is known by its name in many languages, and by both kinds of Arabic names", () => {
  const january = "January Jan يناير جانفي Januar janvier enero styczeń январь Ocak 一月 Januari";
  for (const name of january.split(" ")) assert.deepEqual(at(name), [1], name);
  for (const name of ["كانون الثاني", "كانون ثاني", "de gener", "ม.ค.", "нэгдүгээр сар"])
    assert.deepEqual(at(name), [1], name);
  for (const name of ["سبتمبر", "أيلول", "شتنبر", "Sept.", "wrzesień", "Eylül", "сентября"])
    assert.deepEqual(at(name), [9], name);
});

void test("the months of the Hijri and of the Persian calendar are known by their names", () => {
  const hijri =
    "محرم|صفر|ربيع الأول|ربيع الآخر|جمادى الأولى|جمادى الآخرة|رجب|شعبان|رمضان|شوال|ذو القعدة|ذو الحجة";
  const persian = "فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند";
  for (const names of [hijri, persian])
    for (const [month, name] of names.split("|").entries())
      assert.deepEqual(at(name), [month + 1], name);
});

void test("few names are two months, and each line holds one month", () => {
  const all = MONTH_NAMES.flatMap((names) => names.split("|"));
  const shared = new Set(all.filter((name, place) => all.indexOf(name) !== place));
  assert.deepEqual([...shared].toSorted(), ["lip", "lis", "listopad", "listopada", "meh", "srp"]);
  assert.equal(MONTH_NAMES.length, 12);
  for (const name of all) assert.equal(foldedWords(name), name);
});
