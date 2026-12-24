// Outside English and Arabic, a button goes a step on only when every word of its name is one its
// language's table knows as harmless (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../../src/guard/languages/all.ts";
import { type LanguageWords, phrasesOf } from "../../src/guard/languages/shape.ts";
import { namesSending } from "../../src/guard/sends.ts";
import { namesStep } from "../../src/guard/steps.ts";
import { fewestMs, speedTest, within } from "./speed.ts";

/** The words of a table that make a step alone, but "continue", which English has too. */
const stepsOf = ({ next }: LanguageWords): string[] =>
  phrasesOf(next)
    .map((phrase) => phrase.replaceAll("*", ""))
    .filter((phrase) => phrase !== "continue");

/** `words` with one space, or none in a language that writes none. */
const together = ({ unspaced }: LanguageWords, ...words: readonly string[]): string =>
  words.join(unspaced === true ? "" : " ");

void test("a button whose name goes on to a sending is the person's in every language", () => {
  for (const name of [
    "Procedi all'invio",
    "Continuer vers l'envoi",
    "Continuar para envio",
    "Weiter und Bewerbung schicken",
    "Dalej do wysłania",
    "Продолжить отправку",
    "המשך להגשת המועמדות",
    "Tiếp tục gửi",
    "继续申请",
    "次へ：エントリー",
    "Weiter und zahlen",
    "Jatka Googlella",
    "Continuar y aplicar",
    "Continuar al envío",
    "Fortsett til innsending",
    "Videre til afsendelse",
    "Jatka lähettämiseen",
    "Pokračovat k odeslání",
    "Pokračovať k odoslaniu",
    "Nastavi na slanje",
    "Настави на слање",
    "Continuă la trimitere",
    "Далі до надсилання",
    "Напред към изпращането",
    "Συνέχεια στην αποστολή",
    "Gönderime devam et",
    "지원 계속하기",
    "जमा करने के लिए आगे बढ़ें",
    "জমা দিতে এগিয়ে যান",
    "جمع کرنے کے لیے آگے بڑھیں",
    "ادامه و ارسال",
    "Lanjut ke pengiriman",
    "Teruskan ke penghantaran",
  ]) {
    assert.equal(namesStep(name), false, name);
    assert.equal(namesSending(name, "button"), true, name);
  }
});

void test("no word that sends when it stands alone may stand in a step's name", () => {
  for (const words of LANGUAGES)
    for (const sending of phrasesOf(`${words.sends}, ${words.applications}`)) {
      const word = sending.replace("=", "").replaceAll("*", "");
      const [join = ""] = phrasesOf(words.and);
      const names = stepsOf(words).flatMap((step) => [
        together(words, step, word),
        together(words, word, step),
        together(words, step, join, word),
        together(words, word, join, step),
      ]);
      for (const name of names) assert.equal(namesStep(name), false, name);
    }
});

void test("a word no table knows makes a step's name the person's, wherever it stands", () => {
  for (const words of LANGUAGES) {
    const unknown = words.unspaced === true ? "龘" : "zxqv";
    for (const step of stepsOf(words)) {
      assert.equal(namesStep(together(words, step, unknown)), false, step);
      assert.equal(namesStep(together(words, unknown, step)), false, step);
      for (const at of step.split(" ").keys()) {
        const between = step.split(" ").toSpliced(at, 0, unknown).join(" ");
        assert.equal(namesStep(between), false, between);
      }
      for (const part of phrasesOf(words.parts))
        assert.equal(namesStep(together(words, step, unknown, part)), false, `${step} ${part}`);
    }
  }
});

void test("no harmless word of a table is one of its words that send or are the person's", () => {
  for (const words of LANGUAGES) {
    const { next, add, addLast, saves, before, parts, things } = words;
    const steps = [next, add, addLast, saves, before, parts, things].flatMap(phrasesOf);
    for (const phrase of phrasesOf([words.sends, words.refuses, words.files].join(","))) {
      const word = phrase.replace("=", "").replaceAll("*", "");
      assert.equal(steps.includes(word), false, `${words.language}: ${word}`);
      assert.equal(namesStep(word), false, `${words.language}: ${word}`);
    }
  }
});

void test("a word that only stands before a step is no step", () => {
  for (const { language, saves, before, parts, things, and } of LANGUAGES)
    for (const word of [saves, before, parts, things, and].flatMap(phrasesOf))
      assert.equal(namesStep(word), false, `${language}: ${word}`);
});

const STATES =
  "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR GU VI AS MP";
const PROVINCES = "AB BC MB NB NL NS NT NU ON PE QC SK YT";
const LETTERS = Array.from({ length: 26 }, (_, at) => String.fromCodePoint(65 + at));
const ANSWERS = [
  ...`${STATES} ${PROVINCES}`.split(" "),
  ...LETTERS,
  ..."N/A n/a N.A. n.a. NA Yes No None Do Till".split(" "),
  ...Array.from({ length: 11 }, (_, at) => String(at)),
];

void test("a short answer names no command and no step, whatever a table's word it reads as", () => {
  for (const answer of ANSWERS)
    for (const name of [answer, answer.toLowerCase()]) {
      for (const role of ["button", "radio", "checkbox"])
        assert.equal(namesSending(name, role), false, `${role} ${name}`);
      assert.equal(namesStep(name), false, name);
    }
});

void test("an English word another language sends or ends with names a command, and no step", () => {
  for (const name of ["Fine", "fine", "Fine Arts", "Sand", "sand"]) {
    for (const role of ["button", "radio", "checkbox"])
      assert.equal(namesSending(name, role), true, `${role} ${name}`);
    assert.equal(namesStep(name), false, name);
  }
});

void test("words that only lead to a step name no command in any language", () => {
  for (const { language, before, and, unspaced } of LANGUAGES) {
    const words = [before, and].flatMap(phrasesOf);
    for (const one of words)
      for (const name of [one, ...words.map((other) => [one, other].join(unspaced ? "" : " "))])
        assert.equal(namesSending(name, "button"), false, `${language}: ${name}`);
  }
});

speedTest("a long name of a step's words is read as fast as a short one", 12, () => {
  const base = fewestMs(() => namesStep("Weiter zum nächsten Schritt"), "a short name");
  for (const run of ["weiter ", "zum zur ", "下一步", "第步页", "a ", "保存", "ไป"])
    for (const end of ["", "x", "龘"]) {
      const name = run.repeat(3_000) + end;
      within(
        fewestMs(() => namesStep(name), run),
        base,
        150,
        `${run}${end}`,
      );
    }
});
