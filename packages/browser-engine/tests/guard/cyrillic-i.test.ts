// A Latin "i" in a Ukrainian or Belarusian word reads as the letter that looks the same, in a field's
// words only (ARCHITECTURE §4.4). Made-up labels only. "I" and "i" are Latin in every mixed word here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { withCyrillicI } from "../../src/guard/cyrillic-i.ts";
import { decideAct, type ActContext, type Element } from "../../src/guard/act.ts";
import { isPersonsField, oddOnAButton, oddToAsk, type OddWords } from "../../src/guard/odd.ts";

const box = (name: string, more: Partial<OddWords> = {}): OddWords => ({
  name,
  role: "textbox",
  ...more,
});
/** Those of `names` left to the agent as a text box. */
const agents = (names: readonly string[]) => names.filter((name) => !isPersonsField(box(name)));

// Each Cyrillic letter Unicode's table of look-alikes puts with Latin ones, and those it puts it
// with: confusables.txt of Unicode 17, U+0400 to U+052F, as ICU's skeletons give it.
const LOOK_ALIKES = [
  "ЀÈ ЁË ЄꞒ ЅS Іl Їl̈ ЈJ ЌḰ ЎY̆ АA Бb̄ ВB ЕE КK ЛɅ МM НH ОO РP СC ТT УY ХX Ыbl Ьb ЮlO аa вʙ гr",
  "еe зɜ иᴎ йᴎ̆ кĸ мʍ нʜ оo рp сc тᴛ уy фɸ хx шw ъˉb ыƅi ьƅ яᴙ ѐè ёë ѓŕ єꞓ ѕs іi їï јj ћh̵ ќĸ́",
  "ѝᴎ̀ ўy̆ џu̩ ѡw Ѣb̵ ѣb̵ ѲO̵ ѳo̵ ѴV ѵv ѶV̏ ѷv̏ ѽw҆҇ Ҍb̵ ҍb̵ ґr' ғr̵ ҙɜ̦ ҚK̩ қĸ̩ ҞK̵ ҟĸ̵ ҢH̩",
  "ңʜ̩ ҪC̦ ҫc̦ ҬT̩ ҭᴛ̩ ҮY үy ҰY̵ ұy̵ ҲX̩ һh ҽe ҿę Ӏl ӅɅ̦ ӇH̦ ӈʜ̦ ӉH̦ ӊʜ̦ ӍM̦ ӎʍ̦ ӏl ӐĂ ӑă ӒÄ ӓä",
  "ӔAE ӕae ӖĔ ӗĕ ӘƏ әǝ ӚƏ̈ ӛǝ̈ ӟɜ̈ ӡȝ ӣᴎ̄ ӥᴎ̈ ӦÖ ӧö ӨO̵ өo̵ ӪÖ̵ ӫö̵ ӮȲ ӯȳ ӰŸ ӱÿ ӲY̋ ӳy̋ Ӹbl̈",
  "ӹƅï ԁd ԊǶ ԌG ԍɢ ԐƐ ԑꞓ ԛq ԜW ԝw",
];
// The table puts these with "ʍ", "3", "ɜ" and "ᴙ", which no word of a form is written with. The
// owner's rule of 2026-12-25 names them among those that look like no Latin one.
const NAMED = new Set("мЗзя");

void test("an ordinary word with a Latin i is the agent's, as with its own letter", () => {
  const names = [
    "Iм'я",
    "Iм’я",
    "IМ'Я",
    "IМ’Я",
    "ПРIЗВИЩЕ ТА IМ'Я",
    "ПIБ",
    "ПIБ до змiни",
    "Прiзвище та iм'я",
    "Ваше мiсто",
    "Досвiд роботи",
    "Iмя па бацьку",
  ];
  assert.deepEqual(agents(names), names);
  const cyrillic = [
    "Ім'я",
    "Ім’я",
    "ІМ'Я",
    "ІМ’Я",
    "ПРІЗВИЩЕ ТА ІМ'Я",
    "ПІБ",
    "ПІБ до зміни",
    "Прізвище та ім'я",
    "Ваше місто",
    "Досвід роботи",
    "Імя па бацьку",
  ];
  assert.deepEqual(names.map(withCyrillicI), cyrillic);
  assert.deepEqual(agents(cyrillic), cyrillic);
});

void test("a private word is the person's in both spellings", () => {
  const names = [
    "Iдентифiкацiйний код",
    "Iдентифiкацiйний номер",
    "Податковий номер, iдентифiкацiйний код",
    "Посвiдчення особи: серiя i номер",
    "Мiсяць народження",
    "Рiк народження",
    "Кредитна картка: дiйсна до",
  ];
  assert.deepEqual(agents(names), []);
  const cyrillic = [
    "Ідентифікаційний код",
    "Ідентифікаційний номер",
    "Податковий номер, ідентифікаційний код",
    "Посвідчення особи: серія і номер",
    "Місяць народження",
    "Рік народження",
    "Кредитна картка: дійсна до",
  ];
  // The two differ: a word too short to tell its letters, such as "Рiк", keeps its Latin one.
  assert.deepEqual(agents(names.map(withCyrillicI)), []);
  assert.deepEqual(agents(cyrillic), []);
});

void test("a private word whose Latin i stands for an и, or for an и and an і, is the person's", () => {
  const names = [
    "Дата рожденiя",
    "Iдентiфiкацiонный номер",
    "Матiчнi број",
    "Банковские реквiзiты",
    "Iдентiфiкацiйний код",
    "Банківські реквiзiтi",
    "Номер посвiдки на прожiвання",
  ];
  assert.deepEqual(agents(names), []);
  for (const words of names) {
    assert.equal(isPersonsField(box("Поле", { placeholder: words })), true, words);
    assert.equal(isPersonsField(box("", { beside: words })), true, words);
  }
  assert.equal(isPersonsField(box("День", { groups: ["Дата рожденiя"] })), true);
});

void test("a name as on an ID is the agent's with a Latin i in either language", () => {
  const names = [
    "Iм'я (as on ID card)",
    "Прiзвище (as on ID card)",
    "ПIБ (as on ID card)",
    "Фамiлия (as on ID card)",
  ];
  assert.deepEqual(agents(names), names);
});

void test("a word that may read as a Latin one, or holds another Latin letter, stays the person's", () => {
  assert.deepEqual(
    agents([
      "ВIС",
      "ВІC",
      "РI",
      "рiп",
      "IВАN",
      "Мiсто",
      "Освiта",
      "Iм'я ВIС",
      "Мiстo",
      "Iмeно",
      "Мi\u0308сто",
      "М\u0456\u0308сiто\u200B",
      "М\u{1D422}сто",
      "Ιм'я",
      "ВIС'Я",
      "IМ",
      "IБ",
      "БIС",
    ]),
    [],
  );
});

void test("no letter that Unicode's table puts with a Latin one makes a word Cyrillic", () => {
  const letters = LOOK_ALIKES.flatMap((line) => line.split(" ")).map((row) => row.charAt(0));
  assert.equal(new Set(letters).size, 142);
  assert.deepEqual(
    letters.filter((letter) => !NAMED.has(letter) && withCyrillicI(`${letter}i`) !== `${letter}i`),
    [],
  );
  assert.deepEqual(
    [...NAMED].filter((letter) => withCyrillicI(`${letter}i`) !== `${letter}і`),
    [],
  );
});

void test("a placeholder, a group, the words beside a field and those its page wrote are read so too", () => {
  const plain = box("Notes", {
    placeholder: "Ваше мiсто",
    groups: ["Досвiд"],
    written: ["Ваше мiсто"],
  });
  assert.equal(isPersonsField(plain), false);
  assert.equal(isPersonsField(box("", { beside: "Ваше мiсто" })), false);
  assert.equal(isPersonsField(box("Notes", { placeholder: "Iдентифiкацiйний код" })), true);
  assert.equal(isPersonsField(box("Номер", { groups: ["Посвiдчення особи"] })), true);
  assert.equal(isPersonsField(box("", { beside: "Iдентифiкацiйний код" })), true);
  assert.equal(isPersonsField(box("Notes", { written: ["ВIС"] })), true);
  assert.equal(isPersonsField(box("Notes", { written: "unread" })), true);
});

void test("a radio button beside a word that may be Latin or Cyrillic is the person's", () => {
  const year = { name: "1990", role: "radio", tag: "div" };
  assert.equal(isPersonsField({ ...year, beside: "Выберiте год" }), true);
});

void test("a Serbian tax number as on an ID is no Ukrainian full name", () => {
  const theirs = [
    "ПИБ",
    "П И Б",
    "П.И.Б.",
    "ПИБ:",
    "ПИБ*",
    "П-И-Б",
    "П/И/Б",
    "«пиб»",
    "ПИ\u0306Б",
  ].map((words) => `${words} (as on ID card)`);
  assert.deepEqual(agents([...theirs, "ПІБ (as on ID card)"]), ["ПІБ (as on ID card)"]);
});

const PAGE = "https://orchard-lane.example/apply";
const CONTEXT: ActContext = {
  page: PAGE,
  confirmedSites: [PAGE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};

const choose = (element: Element) =>
  decideAct({ kind: "select", ref: "e1", option: "Київ", means: "City" }, element, CONTEXT);

void test("the name of a button, one that opens a list and a question to the person keep the old rule", () => {
  assert.equal(oddOnAButton("Далi"), true);
  assert.equal(oddToAsk("Яке ваше мiсто?"), true);
  assert.equal(isPersonsField({ name: "Ваше мiсто", role: "button" }), true);
  assert.equal(isPersonsField({ name: "Ваше мiсто" }), true);
  const list = { role: "button", type: "button", inForm: true, opensList: true } as const;
  for (const tag of ["button", "div"]) {
    assert.equal(choose({ ...list, tag, name: "Ваше місто" }).verdict, "allow");
    assert.deepEqual(choose({ ...list, tag, name: "Ваше мiсто" }), {
      verdict: "refuse",
      reason: "sensitive_field",
    });
  }
  const drawn: Element = { role: "combobox", tag: "input", inForm: true, name: "Ваше мiсто" };
  assert.equal(choose({ ...drawn, tag: "select" }).verdict, "allow");
});
