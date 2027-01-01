// The rules that leave a field to the agent know what it asks in full, and all else stays the
// person's (ARCHITECTURE §4.4). The labels here are made from the guard's own words of each language,
// so a word added to a list is tried with all the others.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isAnyPart } from "../../src/answer-words.ts";
import { elementsOf } from "../../src/elements.ts";
import { RUN_TOPICS, TOPICS } from "../../src/guard/first-option-words.ts";
import { questionIn } from "../../src/guard/first-option.ts";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import {
  DOCUMENTS,
  RUN_DOCUMENTS,
  SAYS_AS_ON,
  type SaysAsOn,
} from "../../src/guard/name-as-on-words.ts";
import { nameAsOn } from "../../src/guard/name-as-on.ts";
import { isPersonsField } from "../../src/guard/odd.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";

const every = (lists: readonly (string | undefined)[]) =>
  lists.flatMap(phrasesOf).map((phrase) => phrase.replace(/^=|\*$/g, ""));
const NUMBERS = [...new Set(every(LANGUAGES.map(({ numbers }) => numbers)))];
const PRIVATE = [
  ...new Set(every(LANGUAGES.flatMap(({ personal, accounts }) => [...personal, accounts]))),
];
// A part of an ID and of a date, as some languages name them.
const PARTS =
  "issue date, issued by, valid until, expiry, series, code, date, day, month, year, تاريخ الاصدار, جهه الاصدار, رقم, تاريخ, اليوم, seriya, серия, дата выдачи, дата, день, год, број, datum, serie, ausgestellt am, gültig bis, Ablaufdatum, Kennzahl, date de délivrance, valable jusqu'au, fecha de expedición, validade, data de emissão, scadenza, data wydania, data ważności, seria, tanggal terbit, masa berlaku, ngày cấp, nơi cấp, geçerlilik tarihi, seri, дата видачі, термін дії, जारी तिथि, 签发日期, 有效期, 発行日, 有効期限, 발급일, 만료일, วันที่ออก, วันหมดอายุ".split(
    ", ",
  );
const ANDS = [...new Set(every(LANGUAGES.map(({ and }) => and)))];
const SPACED = SAYS_AS_ON.filter(({ unspaced }) => unspaced !== true);
const RUN = SAYS_AS_ON.filter(({ unspaced }) => unspaced === true);

/** What says "as on `document`" in the words of `says`, with the word of its lists at `at`. */
function asOn({ as, after }: SaysAsOn, document: string, at: number, gap: string): string {
  const one = (list: string | undefined) => {
    const all = phrasesOf(list);
    return all.length === 0 ? [] : [all[at % all.length] ?? ""];
  };
  return [...one(as), document, ...one(after)].join(gap);
}
/** `tails` as each language says them, each after a name in brackets. */
const labelsOf = (tails: readonly string[], says: readonly SaysAsOn[], gap: string) =>
  tails.flatMap((tail, at) => {
    const language = says[at % says.length];
    return language === undefined ? [] : [`Name (${asOn(language, tail, at, gap)})`];
  });
// Every document is tried with some of the words, as all with all take a minute. A list of fewer words
// than this tries more of the documents with each, so none is left out.
const some = (all: readonly string[], from: number, spread: number) => {
  const step = Math.min(all.length, spread);
  return all.filter((_, at) => at % step === from % step);
};
/**
 * `all` cut into `count` parts, each entry with its place in `all`, which picks what it is tried with.
 * A test tries one part, as Bun gives it five seconds and a slow computer needs most of a minute for all.
 */
function inParts<A>(
  all: readonly A[],
  count: number,
): readonly (readonly (readonly [number, A])[])[] {
  return Array.from({ length: count }, (_, part) =>
    [...all.entries()].filter(([at]) => at % count === part),
  );
}
const opened = (labels: readonly string[]) => labels.filter((one) => nameAsOn(one) !== undefined);
const lost = (labels: readonly string[]) =>
  labels.filter((name) => isSensitive({ name }) && !isPersonsField({ name, role: "textbox" }));

const words = every(DOCUMENTS);
const runs = every(RUN_DOCUMENTS);

const JOINED = [...ANDS, "/", ",", "&", "+", ";", "|", "،", "、", "·"];

void describe("a name as on a document", () => {
  void test("is known by whole words", () => {
    for (const list of [...DOCUMENTS, ...RUN_DOCUMENTS]) assert.doesNotMatch(list, /[*=/&+\d]/);
  });

  for (const [script, says, documents, gap, count] of [
    ["words with spaces", SPACED, words, " ", 6],
    ["words with none", RUN, runs, "", 1],
  ] as const) {
    for (const [part, tried] of inParts(says, count * 3).entries())
      void test(`has a way to say it in each language, in ${script}, part ${part + 1}`, () => {
        for (const [from, language] of tried) {
          const labels = some(documents, from, 4).map(
            (one, at) => `Name (${asOn(language, one, at, gap)})`,
          );
          const known = opened(labels);
          assert.notDeepEqual(known, [], JSON.stringify(language));
          // The guard leaves the others to the agent with no rule, so the rule knows every document.
          const missed = labels.filter((name) => !known.includes(name) && isSensitive({ name }));
          assert.deepEqual(missed, []);
        }
      });

    const numbers = [...NUMBERS, ...PARTS];
    for (const [part, tried] of inParts(numbers, count * 2).entries())
      void test(`stays the person's with a number or a part of an ID in its tail, in ${script}, part ${part + 1}`, () => {
        for (const [from, said] of tried) {
          const tails = some(documents, from, Math.min(72, numbers.length)).flatMap((one) => [
            `${one}${said}`,
            `${one} ${said}`,
            `${said} ${one}`,
            `${one}-${said}`,
          ]);
          const labels = labelsOf(tails, says, gap);
          assert.ok(labels.length > 0);
          assert.deepEqual([said, opened(labels), lost(labels)], [said, [], []]);
        }
      });

    for (const [part, tried] of inParts(JOINED, count).entries())
      void test(`stays the person's with a second thing beside it, in ${script}, part ${part + 1}`, () => {
        for (const [from, join] of tried) {
          const tails = some(documents, from, Math.min(72, JOINED.length)).flatMap((one, at) => {
            const next = documents[(at + 1) % documents.length] ?? "";
            return [`${one}${gap}${join}${gap}${next}`, `${one}${gap}${join}${gap}nr`];
          });
          const labels = labelsOf(tails, says, gap);
          assert.ok(labels.length > 0);
          assert.deepEqual([join, opened(labels), lost(labels)], [join, [], []]);
        }
      });
  }
});

// How each language says to choose, before or after what is asked for.
const CHOOSE = [
  "Select %",
  "Choose your %",
  "اختر %",
  "% seçin",
  "% নির্বাচন করুন",
  "Изберете %",
  "Odaberite %",
  "Vyberte %",
  "Vælg %",
  "Selecteer %",
  "Valitse %",
  "Sélectionnez %",
  "Bitte wählen Sie %",
  "Επιλέξτε %",
  "בחר %",
  "% चुनें",
  "Válasszon %",
  "Pilih %",
  "Seleziona %",
  "Velg %",
  "% انتخاب کنید",
  "Wybierz %",
  "Selecione %",
  "Selectați %",
  "Выберите %",
  "Изаберите %",
  "Seleccione %",
  "Välj %",
  "% seçiniz",
  "Оберіть %",
  "% منتخب کریں",
  "Chọn %",
  "请选择%",
  "%を選択してください",
  "%선택하세요",
  "กรุณาเลือก%",
];
const ANY_OPTION =
  "an option, one, any, below, from the list, a value, an answer, item, eine Option, einen Wert, une option, une valeur, un élément, una opción, un valor, un'opzione, uma opção, optie, een waarde, alternativ, mulighed, vaihtoehto, valik, opcję, jedną z opcji, možnost, možnosť, opciju, опцију, опция, вариант, один из вариантов, варіант, επιλογή, אפשרות, خيارا, خيار, من القائمة, گزینه, یک گزینه, آپشن, विकल्प, একটি বিকল্প, seçenek, bir seçenek, seçim, variant, lehetőséget, opsi, pilihan, tùy chọn, mục, opțiune, variantą, parinktį, 选项, 一项, 選項, 項目, オプション, 하나, 항목, 옵션, ตัวเลือก, รายการ".split(
    ", ",
  );
const COUNTRIES = ["Andorra", "Jordan", "Oman"];
// Node and Bun know these in full, each with some spellings of its own, and Electron does not, so
// the guard keeps the names in a table. Bun runs this file too (checks/guard-coverage.ts).
const LOCALES =
  "en en-GB ar ar-SA ar-SY ar-MA fa fa-AF he ur hi bn vi id ms th ja ja-u-ca-japanese ko zh zh-Hant zh-u-ca-chinese de de-AT fr es es-PE it pt nl sv da nb nn fi et lv lt pl cs sk sl hr sr sr-Latn bs mk bg ro hu el tr az ru uk be sq hy ka kk uz mn ne si km my lo am sw ta te he-u-ca-hebrew en-u-ca-islamic en-u-ca-hebrew fa-u-ca-gregory fa-AF-u-ca-gregory ps-u-ca-gregory fa-u-ca-islamic ar-u-ca-islamic tr-u-ca-islamic ur-u-ca-islamic az-u-ca-islamic bn-u-ca-islamic ms-u-ca-islamic id-u-ca-islamic".split(
    " ",
  );
const monthsIn = (locale: string) =>
  Array.from({ length: 12 }, (_, at) => new Date(Date.UTC(1990, at, 15))).flatMap((day) =>
    [
      { month: "long", timeZone: "UTC" } as const,
      { month: "short", timeZone: "UTC" } as const,
      { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" } as const,
    ].map((style) => new Intl.DateTimeFormat(locale, style).format(day)),
  );
const seenAfterBirthDate = (options: readonly string[]) =>
  elementsOf(
    [
      "- form [ref=e1]:",
      "  - generic [ref=e2]: Date of birth",
      "  - textbox [ref=e3]",
      "  - combobox [ref=e9]:",
      ...options.map((text) => `    - option ${JSON.stringify(text)}`),
    ].join("\n"),
  ).get("e9");

void describe("a list with no name after a birth date", () => {
  void test("may ask for a topic that is a part of a date in no language", () => {
    // A short word may be a place in one language and a year in another.
    const partly = every([...TOPICS, ...RUN_TOPICS]).filter(
      (topic) =>
        isAnyPart(topic) ||
        isSensitive({ name: topic }) ||
        questionIn(["Select country", topic]) === undefined,
    );
    assert.deepEqual(partly, []);
  });

  const asking = every(LANGUAGES.map((language) => language.asking));
  const asked = [...NUMBERS, ...PRIVATE, ...PARTS, ...ANY_OPTION, ...words, ...runs, ...asking];
  for (const [part, tried] of inParts(CHOOSE, 8).entries())
    void test(`has no question of its own where its first option asks for a part, a number or any option, part ${part + 1}`, () => {
      for (const [from, says] of tried) {
        const opens = some(asked, from, 6)
          .map((one) => says.replaceAll("%", one))
          .filter((first) => questionIn([first, ...COUNTRIES]) !== undefined);
        assert.deepEqual(opens, []);
        for (const one of ANY_OPTION.slice(0, 8)) {
          const seen = seenAfterBirthDate([says.replaceAll("%", one), ...COUNTRIES]);
          assert.deepEqual(
            [says, seen?.own, seen && isPersonsField(seen)],
            [says, undefined, true],
          );
        }
      }
    });

  for (const [part, tried] of inParts(LOCALES, 4).entries())
    void test(`has none where an option names a month in any language, part ${part + 1}`, () => {
      const months = tried.flatMap(([, locale]) => monthsIn(locale));
      const opens = months.filter((date) => questionIn(["Select country", date]) !== undefined);
      assert.deepEqual(opens, []);
    });

  void test("has none where an option holds a digit of any script", () => {
    assert.equal(questionIn(["Select country", ...COUNTRIES])?.asks, "country");
    const digits = Intl.supportedValuesOf("numberingSystem").map((system) =>
      new Intl.NumberFormat(`en-u-nu-${system}`, { useGrouping: false }).format(1990),
    );
    assert.deepEqual(
      digits.filter((date) => questionIn(["Select country", date]) !== undefined),
      [],
    );
  });

  for (const [part, tried] of inParts(TOPICS, 3).entries())
    void test(`has none for any of its topics where an option may be a date, part ${part + 1}`, () => {
      for (const [, topic] of tried)
        for (const date of ["١ يناير ١٩٩٠ ميلادي", "১৯৯০", "Januar", "ม.ค.", "一月"]) {
          const seen = seenAfterBirthDate([`Select ${phrasesOf(topic)[0]}`, date]);
          assert.deepEqual([topic, seen?.own], [topic, undefined]);
          assert.equal(seen !== undefined && isPersonsField(seen), true);
        }
    });
});
