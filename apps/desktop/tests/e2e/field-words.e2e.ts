// What a field's own words make of it, on a real Chromium tab: a name asked for as on an ID, a
// Cyrillic word with a Latin "i", and a list with no name after a birth date, as the owner chose on
// 2026-12-25 (ARCHITECTURE §4.4). Then a group whose title says no more than "ID".
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost, select } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const ACTED = { acted: true };
const THEIRS = { refused: "sensitive_field" };
const pageOf = (show: string) => `${forms.pageUrl("field-words")}?show=${show}`;
const type = (name: string, text: string, means?: string) => ({
  kind: "type" as const,
  role: "textbox",
  name,
  text,
  ...(means === undefined ? {} : { means }),
});

void test(
  "a name asked for as on an ID is the agent's, and nothing else on it is",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("field-words-names"), pageOf("names"), [
      type("Full name (as on ID card)", "Rana Haddad"),
      type("Birth name (as on ID card)", "Rana Haddad"),
      type("Address (as on ID card)", "1 Orchard Lane"),
      type("Name and number as on ID card", "Rana Haddad"),
    ]);
    assert.deepEqual(answers, [ACTED, THEIRS, THEIRS, THEIRS]);
    assert.deepEqual(kept, ["Rana Haddad", "", "", ""]);
  },
);

void test(
  "a name as on an ID is the agent's where the placeholder is the box's only name",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("field-words-inside"),
      pageOf("inside"),
      [
        type("Nama Sesuai KTP", "Rana Haddad", "full name as on ID card"),
        type("Alamat Sesuai KTP", "1 Orchard Lane", "address as on ID card"),
      ],
    );
    assert.deepEqual(answers, [ACTED, THEIRS]);
    assert.deepEqual(kept, ["Rana Haddad", ""]);
  },
);

void test(
  "a name asked for as on a document's number, on two things or on a card of no kind is the person's",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("field-words-numbered"),
      pageOf("numbered"),
      [
        type("Name laut Reisepass", "Rana Haddad", "Full name"),
        type("Name laut Reisepassnummer", "Rana Haddad", "Full name"),
        type("Name laut Reisepass / Reisepassnummer", "Rana Haddad", "Full name"),
        type("الاسم كما يظهر على البطاقة", "Rana Haddad", "Full name"),
      ],
    );
    assert.deepEqual(answers, [ACTED, THEIRS, THEIRS, THEIRS]);
    assert.deepEqual(kept, ["Rana Haddad", "", "", ""]);
  },
);

void test(
  "a part of a passport or of a birth date is the person's with a Latin i in its word",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("field-words-parts"), pageOf("parts"), [
      type("Серiя", "АВ", "Your city"),
      type("Дата видачi", "АВ", "Your city"),
      type("Мiсяць", "АВ", "Your city"),
    ]);
    assert.deepEqual(answers, [THEIRS, THEIRS, THEIRS]);
    assert.deepEqual(kept, ["", "", "", ""]);
  },
);

void test("a Latin i in a Cyrillic word leaves a private word private", LIMIT, async () => {
  const { answers, kept } = await actsInHost(
    freshFolder("field-words-letters"),
    pageOf("letters"),
    [
      type("Ваше мiсто", "Київ", "Your city"),
      type("Iдентифiкацiйний код", "Київ", "Your city"),
      type("ВIС", "Київ", "Your city"),
      type("Дата рожденiя", "Київ", "Your city"),
    ],
  );
  assert.deepEqual(answers, [ACTED, THEIRS, THEIRS, THEIRS]);
  assert.deepEqual(kept, ["Київ", "", "", ""]);
});

const pick = (name: string, option: string, means: string) => ({ ...select(name, option), means });

void test(
  "an ordinary option of a drawn list is chosen with a Latin i in its word, and no other one",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(freshFolder("field-words-drawn"), pageOf("drawn"), [
      pick("Ваше мiсто", "ВIС", "Your city"),
      pick("Ваше мiсто", "Iдентифiкацiйний код", "Your city"),
      pick("Ваше мiсто", "Чернiгiв", "Your city"),
      // The page does not say that this item is an answer, and it reads as a command.
      pick("Що далi?", "Надiслати заявку", "What comes next"),
      pick("Що далi?", "Чекати на дзвiнок", "What comes next"),
    ]);
    assert.deepEqual(answers, [THEIRS, THEIRS, ACTED, { refused: "drawn_list" }, ACTED]);
    assert.deepEqual(kept, ["Чернiгiв", "Чекати на дзвiнок"]);
  },
);

/** What a pick of `option` in the list with no name gives on the page `show`, and what it holds. */
async function pickOn(show: string, option: string, means?: string) {
  const seen = await actsInHost(freshFolder(`field-words-${show}`), pageOf(show), [
    { ...select("", option), ...(means === undefined ? {} : { means }) },
  ]);
  return { answers: seen.answers, kept: seen.kept };
}

void test(
  "a list with no name after a birth date asks what its first option does",
  LIMIT,
  async () => {
    assert.deepEqual(await pickOn("birth", "Oman"), { answers: [ACTED], kept: ["", "Oman"] });
    assert.deepEqual(await pickOn("yours", "الأردن"), { answers: [ACTED], kept: ["", "الأردن"] });
    assert.deepEqual(await pickOn("latin", "Нiмеччина", "Country"), {
      answers: [ACTED],
      kept: ["", "Нiмеччина"],
    });
  },
);

void test(
  "such a list is the person's where that option asks nothing, was not the one the page opened with, or follows an ID",
  LIMIT,
  async () => {
    assert.deepEqual(await pickOn("day", "Late"), { answers: [THEIRS], kept: ["", ""] });
    assert.deepEqual(await pickOn("dates", "٢ يناير ١٩٩٠ ميلادي"), {
      answers: [THEIRS],
      kept: ["", ""],
    });
    assert.deepEqual(await pickOn("marked", "شَهْر"), { answers: [THEIRS], kept: ["", ""] });
    assert.deepEqual(await pickOn("years", "Ikinci"), { answers: [THEIRS], kept: ["", ""] });
    assert.deepEqual(await pickOn("chosen", "Oman"), { answers: [THEIRS], kept: ["", "Jordan"] });
    assert.deepEqual(await pickOn("passport", "Oman"), { answers: [THEIRS], kept: ["", ""] });
  },
);

/** What typing a number in the group of the page `show` gives, and what its fields then hold. */
const numberOn = (show: string) =>
  actsInHost(freshFolder(`field-words-${show}`), pageOf(show), [type("Number", "12")]);

void test(
  "a number under ID alone or a document that proves identity is the person's, and under Job ID not",
  LIMIT,
  async () => {
    for (const show of ["id", "proof"])
      assert.deepEqual(await numberOn(show), { answers: [THEIRS], kept: ["", ""] }, show);
    assert.deepEqual(await numberOn("job"), { answers: [ACTED], kept: ["12", ""] });
  },
);
