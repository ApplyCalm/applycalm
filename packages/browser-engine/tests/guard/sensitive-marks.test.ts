// The names of the fields only the person fills, from the council's thirteenth round: an Arabic
// sign or digit between words, the grapheme joiner, a pile of marks that holds it, and an Arabic
// vowel or tatweel after a Latin letter (README, ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FieldWords, isSensitive } from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });
const list = { role: "combobox", tag: "select" };

/** The names of the fields of `fields` the guard leaves to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isSensitive(field)).map((field) => field.name);

void test("an Arabic sign or digit between the words of a name or a group parts them", () => {
  assert.deepEqual(
    agents([
      named("Card\u066DName"),
      named("Card\u066AName"),
      named("Card\u066Bname"),
      named("Card Name\u0661required"),
      named("Card: Name\u0663required"),
      named("Passport No\u0661required"),
      named("ID No\u066Drequired"),
      named("Bank a/c\u0661number"),
      named("Name", { groups: ["Payment\u066Dcard"] }),
      named("Do you have a valid ID card? \u0662\u0660\u0662\u0664", list),
      named("هل تملك حساب بنكي؟\u066A", list),
      named("Do you have a bank account? \u0661", list),
      named("Do you have a bank account? (Bank name\u066D\u0301)", list),
      named("A/C:\u0661Number"),
      named("A/C:\u066DNumber"),
      named("Number", { groups: ["A/C:\u0661Number"] }),
      named("Name", { groups: ["Card\u0661(optional)"] }),
      named("ID", { groups: ["Document\u066D(No."] }),
      named("No.", { groups: ["Section\u066D(Card\u066D(16\u066Ddigits)"] }),
      named("Number", { placeholder: "A/C:\u066DNumber" }),
    ]),
    [],
  );
});

void test("an Arabic sign or digit inside a word joins it", () => {
  assert.deepEqual(
    agents([
      named("Pass\u066Cword"),
      named("Pass\u066Dword"),
      named("IB\u0661AN"),
      named("C\u0661VV"),
      named("Date of bi\u066Brth"),
      named("Pass\u0660port number"),
      named("رقم جو\u066Cاز السفر"),
      named("Number", { groups: ["Pay\u066Ament card"] }),
    ]),
    [],
  );
});

void test("a grapheme joiner between words parts them, and a pile of marks does not hide it", () => {
  assert.deepEqual(
    agents([
      named("Password\u034Frequired"),
      named("Confirm\u034Fpassword"),
      named("Card\u034FCVV"),
      named("Iqama\u034Fnumber"),
      named("Number", { groups: ["Passport\u034Fdetails"] }),
      named("Date of birth\u034Frequired"),
      named("IBAN\u034Fcode"),
      named("Password\u034F\u034F\u034F\u034F\u0301required"),
      named("Card\u034Fname"),
      named("Bank a/c\u034Fnumber"),
      named("CVV2\u200B\u034Fcode"),
      named("رقم بطاقتك\u200B\u034Frequired"),
      named("Do you have a bank account? (Bank name\u034F\u0301)", list),
    ]),
    [],
  );
});

void test("an Arabic word read with all its vowels and marks dropped after an unseen character is the person's", () => {
  assert.deepEqual(
    agents([
      named("رقم هوي\u064E\u064E\u064E\u064E\u200B\u0658\u0654ة"),
      named("رقم هوي\u064E\u064F\u0650\u0651\u200B\u0658\u0654ة"),
      named("رقم هوي\u064E\u064F\u0650\u0651\u200B\u0654ة"),
      named("رقم الجو\u064E\u064F\u0650\u0651\u200B\u0654از"),
      named("تاري\u064E\u064F\u0650\u0651\u200B\u0654خ الميلاد"),
      named("رقم", { groups: ["هوي\u064E\u064F\u0650\u0651\u200B\u0654ة"] }),
      named("Document", {
        tag: "textarea",
        placeholder: "رقم هوي\u064E\u064F\u0650\u0651\u200B\u0654ة. لا تذكر مسافات",
      }),
    ]),
    [],
  );
});

void test("an Arabic vowel or tatweel after a Latin letter parts the words", () => {
  assert.deepEqual(
    agents([
      named("Card\u064Ename"),
      named("Card\u064EName"),
      named("Passport No\u064Erequired"),
      named("Bank a/c\u064Enumber"),
      named("Bank a/c\u0640number"),
      named("Name", { groups: ["Payment\u064Ecard"] }),
      named("Name", { groups: ["Payment\u0640card"] }),
    ]),
    [],
  );
});

void test("a name with these signs, the joiner or Arabic vowels that asks for nothing of the person's stays the agent's", () => {
  const names = [
    "First\u034Fname",
    "Cover\u064Eletter",
    "Years of\u034Fexperience",
    "ال\u0627\u0650س\u0652م\u064F الأ\u064Eو\u0651ل",
    "City\u0640name",
    "LinkedIn\u066DURL",
    "Start\u0661date",
    "Why\u034F\u034F\u034F\u034F\u0301 us?",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), names);
});

void test("a pile of marks that holds the grapheme joiner reads as its first four, and a hamza after the joiner joins its letter", () => {
  assert.deepEqual(
    agents([
      named("Pass\u034F\u034F\u034F\u034F\uFE0Fword"),
      named("Pass\u064E\u064E\u064E\u064E\u034F\u0301word"),
      named("Pass\u064E\u064E\u064E\u034F\u0301word"),
      named("\u0631\u0642\u0645 \u0647\u0648\u064A\u064E\u064E\u064E\u064E\u034F\u0301\u0629"),
      named(
        "\u0631\u0642\u0645 \u0631\u062E\u0635\u0629 \u0633\u0627\u064A\u0651\u0651\u0651\u0651\u034F\u0654\u0642",
      ),
      named(
        "\u0628\u0637\u0627\u0642\u0629 \u0627\u064A\u064E\u064F\u0650\u0651\u034F\u0654\u062A\u0645\u0627\u0646",
      ),
      named(
        "\u0631\u0642\u0645 \u0647\u0648\u064A\u064E\u064F\u0650\u0651\u0658\u0654\u200B\u0301\u0629",
      ),
      named(
        "\u0631\u0642\u0645 \u0627\u0644\u062C\u0648\u064E\u064F\u0650\u0651\u0658\u0654\u200B\u0301\u0627\u0632",
      ),
      named(
        "\u0631\u0642\u0645 \u0647\u0648\u064A\u064E\u064F\u0650\u034F\u0301\u0651\u0658\u0654\u0629",
      ),
      named("\u0631\u0642\u0645 \u0647\u0648\u064A\u064E\u064F\u0650\u0651\u0654\u034F\u0629"),
    ]),
    [],
  );
});

void test("a sign inside a word and an unseen character with a mark between words each read their own way", () => {
  assert.deepEqual(
    agents([
      named("Pass\u064Eword\u200B\u0301required"),
      named("Pass\u0640word\u200B\u0301required"),
      named("D\u0651ate of Birth\u200B\u0301Input"),
      named("Num\u064Eber", { groups: ["Payment\u200B\u0301card"] }),
      named("N\u0640ame", { groups: ["Card\u200B\u0301details"] }),
      named("Pass\u034Fword\u200B\u0301required"),
      named("Ca\u034Frd\u200B\u0301name"),
      named("\u0631\u0642\u034F\u0645", { groups: ["\u0647\u0648\u064A\u200B\u0654\u0629"] }),
      named("Ba\u0661nk BIC\u200B\u0301required"),
      named("Ca\u0661rd\u200B\u0301Name"),
      named("Document", {
        tag: "textarea",
        placeholder: "Pa\u064Essport number\u200B\u0655\u0301. Do not include spaces",
      }),
    ]),
    [],
  );
});

void test("the grapheme joiner between words parts them beside an Arabic vowel or digit inside a word", () => {
  assert.deepEqual(
    agents([named("Pass\u064Eword\u034Frequired"), named("Ba\u0661nk BIC\u034Frequired")]),
    [],
  );
});

void test("the dotless beh or qaf inside a Latin word drops from it", () => {
  assert.deepEqual(
    agents([
      named("Passport N\u066Eo"),
      named("Passport N\u066Fo"),
      named("Card\u066E name"),
      named("A/C\u066E number"),
      named("Name", { groups: ["Payment c\u066Eard"] }),
    ]),
    [],
  );
});

void test("an Arabic mark in a compatibility form, or after a letter in one, parts the words", () => {
  assert.deepEqual(
    agents([
      named("Passport No\uFE77required"),
      named("Passport No\uFE71required"),
      named("Passport No\uFCF2required"),
      named("Bank a/c\uFE77number"),
      named("Passport \u2116\u064Erequired"),
      named("Bank a/\u{1D41C}\u064Enumber"),
    ]),
    [],
  );
});

void test("four marks and the grapheme joiner between words part them in a text area", () => {
  assert.deepEqual(
    agents([
      named("Document", {
        tag: "textarea",
        placeholder:
          "\u0631\u0642\u0645\u064E\u064E\u064E\u064E\u034F\u0301\u0627\u0644\u0628\u0637\u0627\u0642\u0629. Do not include spaces",
      }),
      named("Document", {
        tag: "textarea",
        placeholder:
          "\u062A\u0627\u0631\u064A\u062E\u064E\u064E\u064E\u064E\u034F\u0301\u0627\u0644\u0648\u0644\u0627\u062F\u0629. Do not include spaces",
      }),
      named("Document", {
        tag: "textarea",
        placeholder:
          "\u0643\u0644\u0645\u0629\u064E\u064E\u064E\u064E\u034F\u0301\u0627\u0644\u0633\u0631. Do not include spaces",
      }),
      named("Document", {
        tag: "textarea",
        placeholder:
          "Soc.\u064E\u064E\u064E\u064E\u034F\u0301Sec.\u064E\u064E\u064E\u064E\u034F\u0301No.. Do not include spaces",
      }),
      named("Document", {
        tag: "textarea",
        placeholder: "I.D.\u064E\u064E\u064E\u064E\u034F\u0301Number. Do not include spaces",
      }),
    ]),
    [],
  );
});

void test("Arabic words parted by an unseen character and a mark read apart, beside a sign inside a word", () => {
  assert.deepEqual(
    agents([
      named("Number", {
        groups: [
          "\u0623\u062F\u062E\u0644\u200B\u0301\u0631\u0642\u0645\u200B\u0301\u0647\u0648\u064A\u062A\u0643\u200B\u0301\u0627\u0644\u0648\u0637\u0646\u064A\u0629",
        ],
      }),
      named("Number", {
        groups: [
          "\u0623\u062F\u034F\u062E\u0644\u200B\u0301\u0631\u0642\u0645\u200B\u0301\u0647\u0648\u064A\u062A\u0643\u200B\u0301\u0627\u0644\u0648\u0637\u0646\u064A\u0629",
        ],
      }),
      named("ID", {
        groups: [
          "\u0623\u062F\u0661\u062E\u0644\u200B\u0301\u0631\u0642\u0645\u200B\u0301\u0647\u0648\u064A\u062A\u0643\u200B\u0301\u0627\u0644\u0648\u0637\u0646\u064A\u0629",
        ],
      }),
      named("#", {
        groups: [
          "\u0623\u062F\u064E\u062E\u0644\u200B\u0301\u0631\u0642\u0645\u200B\u0301\u0647\u0648\u064A\u062A\u0643\u200B\u0301\u0627\u0644\u0648\u0637\u0646\u064A\u0629",
        ],
      }),
      named("MM/YY", {
        groups: [
          "\u0627\u0644\u0627\u0633\u0645\u200B\u0301\u0639\u0644\u0649\u200B\u0301\u0628\u0637\u0627\u0642\u062A\u0643",
        ],
      }),
      named("No.", {
        placeholder:
          "\u0623\u062F\u062E\u0644\u200B\u0301\u0631\u0642\u0645\u200B\u0301\u062C\u0648\u0627\u0632\u200B\u0301\u0627\u0644\u0633\u0641\u0631",
      }),
    ]),
    [],
  );
});

/** The milliseconds the guard takes to read `field`. */
function timeOf(field: FieldWords): number {
  const started = performance.now();
  isSensitive(field);
  return performance.now() - started;
}

/**
 * Whether the guard reads `field` in under three times what it takes for `like`, and 20 ms, at the
 * fewest of five reads each, taken in turn so that a busy moment slows both.
 */
function asFast(field: FieldWords, like: FieldWords): boolean {
  const likes: number[] = [];
  const fields: number[] = [];
  for (const _ of [1, 2, 3, 4, 5]) {
    likes.push(timeOf(like));
    fields.push(timeOf(field));
  }
  return Math.min(...fields) < 3 * Math.min(...likes) + 20;
}

// The guard reads such a field twice, the second time with each of these as a space. The test
// makes a hundred long reads, which take seconds while the other checks run beside it.
void test(
  "a name or a group of many joiners, Arabic digits or signs, or Arabic vowels after Latin letters is read about as fast as twice as many words",
  { timeout: 30_000 },
  () => {
    const words = `Card${" a".repeat(4_000)}`;
    for (const unit of ["a\u034F", "a\u064E", "\u034F\u0301", "a\u0661", "a\u066D"]) {
      const marks = `Card ${unit.repeat(4_000 / unit.length)}`;
      assert.ok(asFast(named(marks), named(words)), `name ${JSON.stringify(unit)}`);
      assert.ok(
        asFast(named("Number", { groups: [marks] }), named("Number", { groups: [words] })),
        `group ${JSON.stringify(unit)}`,
      );
    }
  },
);
