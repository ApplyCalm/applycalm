// A list with no name after a birth date takes its question from its first option, as the owner chose
// on 2026-12-25. After an ID it asks what the field before it does (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { elementsOf } from "../../src/elements.ts";
import { isBirthDate } from "../../src/guard/birth-date.ts";
import { questionIn } from "../../src/guard/first-option.ts";
import { isPersonsField } from "../../src/guard/odd.ts";

const COUNTRIES = ["Andorra", "Jordan", "Oman"];

/** A read of `before` over a list of `options` that nothing names, the first one chosen. */
function treeOf(before: readonly string[], options: readonly string[]): string {
  return [
    "- form [ref=e1]:",
    ...before.map((line) => `  ${line}`),
    "  - generic [ref=e8]:",
    "    - combobox [ref=e9]:",
    ...options.map((text, at) => `      - option "${text}"${at === 0 ? " [selected]" : ""}`),
  ].join("\n");
}
const BIRTH = ["- generic [ref=e2]: Date of birth", "- textbox [ref=e3]"];
const seenIn = (before: readonly string[], options: readonly string[]) =>
  elementsOf(treeOf(before, options)).get("e9");

const NO_QUESTIONS = [
  "Select...",
  "-- Select --",
  "Please select",
  "Select one",
  "Select an option",
  "Select an item from the list",
  "Select a value",
  "Select below",
  "Bitte wählen",
  "Bitte wählen Sie",
  "请选择",
  "Seçiniz",
  "Day",
  "Month",
  "Year",
  "Country of birth",
  "Andorra",
  "",
  "Select day",
  "Select a month",
  "Select the year",
  "Select date",
  "Select number",
  "Select your number",
  "Select series",
  "Select issue date",
  "Select issued by",
  "Tag wählen",
  "Wählen Sie den Tag",
  "Sélectionnez le mois",
  "Seleccione el año",
  "Выберите месяц",
  "Ay seçiniz",
  "اختر اليوم",
  "请选择年份",
  "月を選択してください",
  "Sеlect country",
  "Select day of the month",
  "Select a part of the date",
  "Select the first two digits",
  "Select what applies",
  "اختر خيارا",
  "اختر خيارًا",
  "اختر واحدا من القائمة",
  "اختر سنة الميلاد",
  "Bitte wählen Sie eine Option",
  "Wählen Sie bitte aus der Liste",
  "Veuillez choisir une option",
  "Veuillez sélectionner une valeur dans la liste",
  "Por favor, seleccione una opción",
  "Seleccione una de las opciones",
  "Selezionare un elemento",
  "Kies een van de opties",
  "Välj ett av alternativen",
  "Proszę wybrać jedną z opcji",
  "Выберите один из вариантов",
  "Оберіть один із варіантів",
  "Lütfen bir seçim seçiniz",
  "请选择一个选项",
  "いずれかを選択してください",
  "하나를 선택하세요",
  "กรุณาเลือกหนึ่งรายการ",
  "Select country and day",
  "Select country number",
];
const DATES_ONLY: readonly (readonly string[])[] = [
  [],
  [""],
  ["1", "2", "3"],
  ["01", "02", "Unknown"],
  ["1990", "1991"],
  ["1990-1995", "1996-2000"],
  ["January", "February", "March"],
  ["Jan", "Feb", "Mar"],
  ["1 - January", "2 - February"],
  ["Januar", "Februar"],
  ["января", "февраля"],
  ["Май", "Июнь", "Июль"],
  ["юни", "юли"],
  ["يناير", "فبراير"],
  ["كانون الثاني", "شباط"],
  ["1月", "2月"],
  ["1990年", "1991年"],
  ["Tháng 1", "Tháng 2"],
  ["١ يناير ١٩٩٠ ميلادي", "٢ يناير ١٩٩٠ ميلادي"],
  ["سنة 1990", "سنة 1991"],
  ["1st", "2nd"],
  ["Day 1", "Day 2"],
  ["一月", "二月"],
  ["Oman", "Jordan", "Andorra", "1990"],
  ["Oman", "Jordan", "Andorra", "January"],
  ["Oman", "Jordan", "Andorra", "Early May"],
  ["Oman", "Jordan", "Andorra", "Day"],
  ["Oman", "Jordan", "Andorra", "شهر"],
  ["Oman", "Jordan", "Andorra", "شَهْر"],
  ["Oman", "Jordan", "Andorra", "D"],
  ["Oman", "Jordan", "Andorra", "เดือน ม.ค."],
  ["Oman", "Jordan", "Andorra", "Zone ४"],
];

const HAN_DATES = [
  "五月",
  "五月份",
  "腊月",
  "冬月",
  "三十日晚",
  "五月间",
  "五月初三",
  "腊月二十 周五",
  "甲戌年",
  "一九九五年五月",
  "一九九五年出生",
  "一九九五年属猪",
  "昭和五年",
  "昭和五年生まれ",
  "五月上旬",
  "五月五日（月）",
  "十二月 三十一日 星期日",
];
// How a language says "your" at a word's end.
const YOURS = [
  ["اختر بلدك", "بلدك"],
  ["اختر دولتك", "دولتك"],
  ["اختر جنسيتك", "جنسيتك"],
  ["اختر مدينتك", "مدينتك"],
  ["اختر جنسك", "جنسك"],
  ["اختر بلد إقامتك", "بلد إقامتك"],
  ["Uyruğunuzu seçiniz", "Uyruğunuzu"],
  ["Şehrinizi seçiniz", "Şehrinizi"],
  ["Válassza országát", "országát"],
  ["Valitse maasi", "maasi"],
  ["کشورتان را انتخاب کنید", "کشورتان را"],
  ["کشورتان انتخاب کنید", "کشورتان"],
  ["בחר ארצך", "ארצך"],
  ["Pilih negaramu", "negaramu"],
] as const;

void describe("the question a first option asks", () => {
  void test("is what stands beside its word of asking", () => {
    for (const [first, asks] of [
      ["------- Select country of birth --------", "country of birth"],
      ["Select your nationality", "your nationality"],
      ["Please choose a city...", "a city"],
      ["-- Pick gender --", "gender"],
      ["Bitte wählen Sie Ihr Geburtsland", "Sie Ihr Geburtsland"],
      ["Sélectionnez votre pays", "votre pays"],
      ["Seleccione país", "país"],
      ["Выберите страну", "страну"],
      ["Ülke seçiniz", "Ülke"],
      ["اختر الدولة", "الدولة"],
      ["देश चुनें", "देश"],
      ["请选择国籍", "国籍"],
      ["国籍を選択してください", "国籍を"],
      ["เลือกประเทศ", "ประเทศ"],
    ] as const)
      assert.deepEqual([first, questionIn([first, ...COUNTRIES])?.asks], [first, asks]);
  });

  void test("is none where it only says how to answer, or names a part of a date or of an ID", () => {
    for (const first of NO_QUESTIONS)
      assert.deepEqual([first, questionIn([first, ...COUNTRIES])?.asks], [first, undefined]);
  });

  void test("is there over a country whose name holds a month's word, and not over that word", () => {
    const countries = ["Svalbard and Jan Mayen", "Гонконг (САР)", "Гонконг, САР на Китай"];
    for (const country of countries)
      assert.equal(questionIn(["Select country", "Oman", country])?.asks, "country", country);
    for (const month of ["Jan", "сар", "нэгдүгээр сар"])
      assert.equal(questionIn(["Select country", "Oman", month]), undefined, month);
  });

  void test("is none over numbers, the names of months, or no other option", () => {
    for (const others of DATES_ONLY)
      assert.deepEqual(
        [others, questionIn(["Select country", ...others])?.asks],
        [others, undefined],
      );
  });
});

void describe("the question of a list with a Latin i in its Cyrillic words", () => {
  void test("is there with a Latin i in a Cyrillic word of it or of another option", () => {
    // The page is asked for the option as it wrote it.
    assert.deepEqual(questionIn(["Оберіть мiсце народження", "Київ", "Чернiгiв"]), {
      option: "Оберіть мiсце народження",
      asks: "місце народження",
    });
    for (const country of ["Нiмеччина", "Грузiя", "Iндiя", "Чорногорiя"])
      assert.equal(questionIn(["Select country", "Oman", country])?.asks, "country", country);
  });

  void test("is none over a month with such an i, or a word that is odd for another reason", () => {
    const others = [
      "Сiчень",
      "сiчня",
      "Квiтень",
      "Липень",
      "iюля",
      "1 сiчня",
      "День",
      "Мiсяць",
      "Рiк",
      "ВIС",
      "Нiмеччинa",
      "Нiмеччина\u200B",
      "Нi\u0308меччина",
    ];
    for (const other of others)
      assert.equal(questionIn(["Select country", "Oman", other]), undefined, other);
    const firsts = [
      "Оберіть мiсяць",
      "Оберіть мiсяць народження",
      "Оберіть iдентифiкацiйний код",
      "Оберіть країнy",
      // No letter of its first word is surely Cyrillic.
      "Оберiть країну",
    ];
    for (const first of firsts)
      assert.equal(questionIn([first, "Україна", "Польща"]), undefined, first);
  });
});

void describe("a list's other options and its question", () => {
  void test("is there over a line or stars between the options, and needs one that has words", () => {
    for (const line of ["-----", "***", "……", "= = ="])
      assert.equal(questionIn(["Select country", line, "Oman"])?.asks, "country", line);
    for (const others of [["-----"], ["-----", "***"], ["", "-----"]])
      assert.equal(questionIn(["Select country", ...others]), undefined, others.join());
    // A sign that is no line may stand for a month or a number.
    for (const sign of ["\u32C0", "\u3280", "\u{1F4C5}"])
      assert.equal(questionIn(["Select country", "Oman", sign]), undefined, sign);
  });

  void test("is there over a place whose name holds one letter or a number of a date", () => {
    const places = [
      "Washington, D.C.",
      "四日市市",
      "三重県四日市市",
      "廿日市市",
      "三日月町",
      "Кам\u02BCянське",
    ];
    for (const place of places)
      assert.equal(questionIn(["Select city", "Oman", place])?.asks, "city", place);
    for (const odd of ["Kam\u02BCianske", "Кам\u02BC", "\u02BCянське", "Кам\u02BBянське"])
      assert.equal(questionIn(["Select city", "Oman", odd]), undefined, odd);
  });

  void test("is none over a date in Chinese words, whatever stands before or after it", () => {
    for (const date of HAN_DATES)
      assert.equal(questionIn(["Select country", "Oman", date]), undefined, date);
  });

  void test("asks for a thing of the person's, as a language says your at a word's end", () => {
    for (const [first, asks] of YOURS)
      assert.deepEqual([first, questionIn([first, ...COUNTRIES])?.asks], [first, asks]);
  });
});

void test("a birth date is one alone, in any of the languages", () => {
  for (const words of [
    "Date of birth",
    "Date of birth *",
    "Your date of birth:",
    "Date of Birth (DD/MM/YYYY)",
    "Birthday",
    "Year of birth",
    "Geburtsdatum",
    "Date de naissance",
    "Fecha de nacimiento",
    "Дата рождения",
    "Дата народження",
    "Doğum tarihi",
    "تاريخ الميلاد",
    "जन्म तिथि",
    "出生日期",
    "生年月日",
    "생년월일",
    "วันเกิด",
    "Ngày sinh",
  ])
    assert.deepEqual([words, isBirthDate(words)], [words, true]);
  for (const words of [
    "",
    "Date",
    "Date of issue",
    "Passport number",
    "ID card",
    "Date of birth and passport number",
    "Date of birth (as in passport)",
    "Passport date of birth",
    "Place of birth",
    "Birth certificate number",
    "Child's date of birth, ID number",
    "Password",
    "Bank account",
    "出生日期 护照号码",
  ])
    assert.deepEqual([words, isBirthDate(words)], [words, false]);
});

function noQuestion(box: ReturnType<typeof seenIn>, first = "combobox") {
  assert.ok(box, first);
  assert.equal(box.own, undefined, first);
}

void describe("a list with no name", () => {
  const FIRST = "--- Select country of birth ---";
  const own = { option: FIRST, asks: "country of birth" };

  void test("after a birth date keeps what its first option asks beside that date", () => {
    const seen = seenIn(BIRTH, [FIRST, ...COUNTRIES]);
    assert.deepEqual([seen?.beside, seen?.own], ["Date of birth", own]);
  });

  void test("after another such list, and after lists of the date's parts, keeps its own too", () => {
    const parts = [
      "- generic [ref=e2]: Date of birth",
      "- combobox [ref=e3]:",
      '  - option "Day" [selected]',
      '  - option "1"',
      "- combobox [ref=e4]:",
      '  - option "Select country of residence" [selected]',
      '  - option "Oman"',
    ];
    const seen = elementsOf(treeOf(parts, [FIRST, ...COUNTRIES]));
    noQuestion(seen.get("e3"));
    assert.equal(seen.get("e4")?.own?.asks, "country of residence");
    const last = seen.get("e9");
    assert.deepEqual([last?.beside, last?.own], ["Date of birth", own]);
  });

  void test("keeps the question before it after an ID, a password or a bank account", () => {
    for (const before of [
      "Passport number",
      "National ID",
      "Password",
      "Bank account number",
      "Date of birth and passport number",
    ]) {
      const seen = seenIn([`- textbox "${before}" [ref=e3]`], [FIRST, ...COUNTRIES]);
      assert.deepEqual([before, seen?.beside, seen?.own], [before, before, undefined]);
    }
  });

  void test("keeps that question for a part of the date, and with words of its own beside it", () => {
    for (const first of ["Day", "Select day", "Select number", "Select..."])
      noQuestion(seenIn(BIRTH, [first, "1", "2"]), first);
    const told = [...BIRTH, "- text: (as in your passport)"];
    noQuestion(seenIn(told, [FIRST, ...COUNTRIES]));
    const named = treeOf(BIRTH, [FIRST, ...COUNTRIES]).replace("combobox", 'combobox "Day"');
    noQuestion(elementsOf(named).get("e9"));
  });

  void test("of dates in Arabic digits is the person's, whatever its first option asks", () => {
    const birth = ["- generic [ref=e2]: تاريخ الميلاد", "- textbox [ref=e3]"];
    const days = ["١ يناير ١٩٩٠ ميلادي", "٢ يناير ١٩٩٠ ميلادي"];
    for (const first of ["اختر خيارا", "اختر الدولة", "اختر"]) {
      const seen = seenIn(birth, [first, ...days]);
      assert.deepEqual([first, seen?.own, seen && isPersonsField(seen)], [first, undefined, true]);
    }
  });

  void test("whose first line is no option, as a group of them is, has none", () => {
    const grouped = treeOf(BIRTH, []).concat(
      `\n      - group "Asia":\n        - option "${FIRST}"\n        - option "Oman"`,
    );
    noQuestion(elementsOf(grouped).get("e9"));
  });
});
