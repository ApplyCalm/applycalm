// The words of a form that ask nothing, in the languages of the world's forms (ARCHITECTURE §12).
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPart, onlyHow, saysChoose } from "../src/answer-words.ts";
import { elementsOf } from "../src/elements.ts";
import { asksNothing } from "../src/said-before.ts";
import { fewestMs, speedTest, within } from "./guard/speed.ts";

const DATES: Readonly<Record<string, readonly string[]>> = {
  de: ["Geburtsdatum", "Tag", "Monat", "Jahr", "TT.MM.JJJJ", "Bitte wählen"],
  fr: ["Date de naissance", "Jour", "Mois", "Année", "jj/mm/aaaa", "Veuillez sélectionner"],
  es: [
    "Fecha de nacimiento",
    "Día",
    "Mes",
    "Año",
    "dd/mm/aaaa",
    "Seleccione...",
    "Seleccione una opción",
  ],
  pt: ["Data de nascimento", "Dia", "Mês", "Ano", "dd/mm/aaaa", "Selecione"],
  pl: ["Data urodzenia", "Dzień", "Miesiąc", "Rok", "DD.MM.RRRR", "Wybierz"],
  ru: ["Дата рождения", "День", "Месяц", "Год", "ДД.ММ.ГГГГ", "Выберите"],
  el: ["Ημερομηνία γέννησης", "Ημέρα", "Μήνας", "Έτος", "ηη/μμ/εεεε", "Επιλέξτε"],
  tr: ["Doğum tarihi", "Gün", "Ay", "Yıl", "gg.aa.yyyy", "Seçiniz"],
  az: ["Doğum tarixi", "Gün", "Ay", "İl", "GG.AA.İİİİ", "Seçin"],
  he: ["תאריך לידה", "יום", "חודש", "שנה", "יום/חודש/שנה", "בחרו"],
  fa: ["تاریخ تولد", "روز", "ماه", "سال", "سال/ماه/روز", "انتخاب کنید"],
  hi: ["जन्म तिथि", "दिन", "महीना", "वर्ष", "दिन/माह/वर्ष", "कृपया चुनें"],
  th: ["วันเกิด", "วัน", "เดือน", "ปี", "วัน/เดือน/ปี", "กรุณาเลือก"],
  vi: ["Ngày sinh", "Ngày", "Tháng", "Năm", "ngày/tháng/năm", "Vui lòng chọn"],
  ja: ["生年月日", "日", "月", "年", "年/月/日", "選択してください"],
  zh: ["出生日期", "日", "月", "年", "年-月-日", "请选择"],
  ko: ["생년월일", "일", "월", "년", "년/월/일", "선택하세요"],
};

const besideOf = (tree: readonly string[], ref: string) =>
  elementsOf(tree.join("\n")).get(ref)?.beside;

for (const [language, [asks = "", ...names]] of Object.entries(DATES))
  void test(`${language}: a field named only by a part of its answer, or by how to answer, shows its question`, () => {
    assert.equal(asksNothing(asks), false, asks);
    // Three fields of one block, as a date in three lists is.
    for (const name of names) {
      const tree = [
        "- generic [ref=e1]:",
        `  - generic [ref=e2]: ${asks}`,
        "  - generic [ref=e3]:",
        `    - combobox "${name}" [ref=d0]`,
        `    - combobox "${name}" [ref=d1]`,
        '    - textbox "Email" [ref=e4]',
      ];
      for (const ref of ["d0", "d1"]) assert.equal(besideOf(tree, ref), asks, `${name} ${ref}`);
    }
  });

void test("a question that holds such a word is still a question", () => {
  const questions = [
    ["Tag der Geburt", "Nummer des Reisepasses", "Année de naissance", "Año de nacimiento"],
    ["Rok urodzenia", "Год рождения", "Doğum yılı", "שנת לידה", "سال تولد", "जन्म वर्ष"],
    ["ปีเกิด", "Năm sinh", "生年", "出生年份", "출생 연도", "口座番号", "银行账号", "계좌번호"],
  ].flat();
  for (const question of questions) assert.equal(asksNothing(question), false, question);
});

void test("words that say what to choose are known at the end their language puts the verb", () => {
  const choose = [
    ["Bitte wählen Sie Ihr Jahr", "Wählen Sie", "Choisissez votre année", "Seleccione su año"],
    ["Selecione o ano", "Scegli l'anno", "Selectați anul", "Kies je jaar", "Välj år", "Vælg år"],
    ["Valitse vuosi", "Proszę wybrać rok", "Vyberte rok", "Válasszon évet", "Izaberite godinu"],
    ["Изберете година", "Выберите год", "Оберіть рік", "Επιλέξτε έτος", "Yılınızı seçiniz"],
    ["בחרו שנה", "سال را انتخاب کنید", "سال منتخب کریں", "अपना वर्ष चुनें", "বছর নির্বাচন করুন"],
    [
      "Pilih tahun",
      "Chọn năm",
      "กรุณาเลือกปี",
      "年を選択してください",
      "请选择年份",
      "연도를 선택하세요",
    ],
  ].flat();
  for (const words of choose) assert.equal(saysChoose(words), true, words);
  for (const words of ["Geburtsjahr", "Kiesgrube", "Вибір", "選択科目", "년도", "Wahlkreis"])
    assert.equal(saysChoose(words), false, words);
});

void test("a word is read the same with its accents apart, wide, or with vowel marks", () => {
  assert.equal(isPart("Année".normalize("NFD")), true);
  assert.equal(isPart("ANNÉE"), true);
  assert.equal(onlyHow("-- Bitte wählen --"), true);
  assert.equal(onlyHow("（必須）"), true);
  assert.equal(onlyHow("Bitte wählen Sie Ihr Geburtsjahr"), false);
});

/** The time to read a hint with `count` times `inside` in it. */
const read = (inside: string, count: number) =>
  fewestMs(() => asksNothing(`Wählen${inside.repeat(count)}x`), JSON.stringify(inside));

// Each read goes through the same loops, so what slows one, as a count of the lines run, slows the
// others. A reader that looks at the marks again from each one takes four times as long for twice as
// many. The words are as many characters as the marks, and "…" costs most, as NFKC makes it three.
speedTest(
  "many marks inside a hint take twice as long as half of them, and about as long as words",
  45,
  () => {
    const words = read("Ihr ", 32_000);
    for (const mark of ["\t", ".", "…", "- "]) {
      const all = read(mark, 128_000);
      within(all, read(mark, 64_000), 20, `${JSON.stringify(mark)} against half as many`);
      within(all, words, 20, `${JSON.stringify(mark)} against words`);
    }
  },
);
