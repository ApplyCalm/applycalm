// A field whose words hold an odd character inside or between words is the person's, whatever the
// words say, as the owner chose for Question 74 (README; ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPersonsField, oddToAsk } from "../../src/guard/odd.ts";
import type { FieldWords } from "../../src/guard/sensitive.ts";

const named = (name: string, more: Partial<FieldWords> = {}): FieldWords => ({ name, ...more });
const list = { role: "combobox", tag: "select" };
const wrote = (written: readonly string[] | "unread") => ({ name: "Start date", written });

/** The names of the fields of `fields` left to the agent. */
const agents = (fields: readonly FieldWords[]) =>
  fields.filter((field) => !isPersonsField(field)).map((field) => field.name);

void test("an unseen character inside a word or between two is the person's, in a name, a placeholder or a group", () => {
  assert.deepEqual(
    agents([
      named("First\uFE0Fname"),
      named("Pass\u206Aword"),
      named("Years of\u034Fexperience"),
      named("First\u034Fname"),
      named("City\u2061name"),
      named("Start\u200C date"),
      named("الاسم\u200F الأول"),
      named("Notes", { placeholder: "Any\u200Bthing else" }),
      named("Number", { groups: ["Pass\u206Aport"] }),
    ]),
    [],
  );
});

void test("a mark of direction is the person's wherever it stands, as an override turns the words round", () => {
  assert.deepEqual(
    agents([
      named("\u202ENABI\u202C"),
      named("\u202Erebmun tropssaP"),
      named("Number", { groups: ["\u202EtropssaP"] }),
      named("Notes", { placeholder: "\u202Ehtrib fo etaD" }),
      named("\u202Dداليملا خيرات"),
      named("\u2067# Passport\u2069"),
      named("\u202B# Card\u202C"),
      named("\u200FFirst name"),
      named("First name:\u200F"),
      named("الاسم الأول\u200F"),
      named("\u2067\u202BCity\u202C\u2069"),
      named("Notes", { placeholder: "\u200EAnything else?" }),
    ]),
    [],
  );
});

void test("any other unseen character is the person's wherever it stands, as one after Bank or Passport", () => {
  assert.deepEqual(
    agents([
      named("Passport\u206A#"),
      named("Number\u206A", { groups: ["Passport"] }),
      named("Bank\uFE0F", list),
      named("\u2709\uFE0FBank", list),
      named("\u2709\uFE0F Email"),
      named("\u034FCity"),
      named("City\u200B"),
      named("Notes", { placeholder: "Anything else?\u2060" }),
    ]),
    [],
  );
});

void test("a Hangul filler is the person's wherever it stands, as Unicode ignores it though it calls it a letter", () => {
  const names = ["City\u3164", "\u3164City", "\u3164", "City\u115F", "Start\u3164date"];
  assert.deepEqual(agents([...names.map((name) => named(name)), named("Bank\u3164", list)]), []);
});

void test("a control character is the person's, but a tab or a line's end, which a label's text holds", () => {
  const controls = [
    "Pass\u007Fword",
    "Pass\u0008word",
    "Pass\u0090word",
    "Bank\u0085",
    "Bank\u001F",
    "City\u000B",
    // A form feed, and a line's or a paragraph's separator, draw as nothing in a page's text.
    "Pass\fword",
    "Pass\u2028word",
    "Pass\u2029word",
    "رقم ال\u2029هوية",
  ];
  assert.deepEqual(agents(controls.map((name) => named(name))), []);
  const spaces = ["First\tname", "First name\n", "First\r\nname"];
  assert.deepEqual(agents(spaces.map((name) => named(name))), spaces);
  assert.equal(isPersonsField(wrote(["\n  Start date\n  ", "Pick a day\t"])), false);
});

void test("a mark after an unseen character is the person's wherever it stands", () => {
  assert.deepEqual(
    agents([
      named("First name\u200C\u0301"),
      named("\u2060\u0301First name"),
      named("Do you have a bank account? (Bank name\u034F\u0301)", list),
      named("City", { groups: ["Address\u200D\u064E"] }),
    ]),
    [],
  );
});

void test("an emoji's variation selector between two words or before a keycap's mark, and a byte order mark inside a word, are the person's too", () => {
  assert.deepEqual(
    agents([
      named("1\uFE0F\u20E3 First name"),
      named("Phone \u260E\uFE0F number"),
      named("First\uFEFFname"),
    ]),
    [],
  );
});

void test("a pile of marks is the person's, as the page wrote it or as NFKC gives it", () => {
  assert.deepEqual(
    agents([
      named("Why\u0301\u0301\u0301\u0301\u0301 us?"),
      named("First name\u0300\u0301\u0302\u0303\u0304\u0305"),
      named("City\uFF9E\uFF9E\uFF9E\uFF9F\uFF9F"),
      // U+0344 is one mark that NFKC makes two.
      named("City\u0344\u0344\u0344"),
    ]),
    [],
  );
});

void test("up to four marks on a letter, as a word with its accents, is not", () => {
  assert.deepEqual(agents([named("Re\u0301sume\u0301"), named("City\u0301\u0302\u0303\u0304")]), [
    "Re\u0301sume\u0301",
    "City\u0301\u0302\u0303\u0304",
  ]);
});

void test("an Arabic mark, digit or sign inside or beside a Latin word is the person's", () => {
  assert.deepEqual(
    agents([
      named("IB\u0661AN"),
      named("Pass\u066Cword"),
      named("Start\u0661date"),
      named("Cover\u064Eletter"),
      named("City\u0640name"),
      named("LinkedIn\u066DURL"),
      named("Card\u06F1name"),
      named("Passport\u0651"),
      named("\u0662Passport"),
      named("A/C:\u0661Number"),
      named("Name", { groups: ["Card\u0661(optional)"] }),
      named("Number", { placeholder: "A/C:\u066DNumber" }),
      // NFKC gives the tatweel and a fathatan, and Latin letters from mathematical ones.
      named("Pass\uFE71word"),
      named("\u{1D408}\u{1D401}\u0661\u{1D400}\u{1D40D}"),
    ]),
    [],
  );
});

void test("each Arabic mark, digit and sign the earlier readings knew is odd beside a Latin letter", () => {
  // The vowels and other marks, the superscript alef, the tatweel, and the digits and signs.
  const ranges = [
    [0x64b, 0x65f],
    [0x670, 0x670],
    [0x640, 0x640],
    [0x660, 0x66d],
  ];
  const known = ranges.flatMap(([from = 0, to = 0]) =>
    Array.from({ length: to - from + 1 }, (_, at) => String.fromCodePoint(from + at)),
  );
  assert.equal(known.length, 37);
  assert.deepEqual(agents(known.map((char) => named(`Pass${char}word`))), []);
});

void test("Arabic marks, digits and signs among Arabic words or apart from a Latin word, and Arabic stops, are not", () => {
  const names = [
    "الاِسْمُ الأَوّل",
    "Phone \u0660\u0665\u0660\u0661\u0662\u0663",
    "سنوات الخبرة \u0665",
    "LinkedIn\u061F",
    "رابط GitHub\u060C إن وجد",
    "City; \u0661",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), names);
});

void test("the words a page wrote for a field count as its name, and words the guard could not read are the person's", () => {
  assert.equal(isPersonsField(wrote(["Start\uFEFFdate"])), true);
  assert.equal(isPersonsField(wrote(["IB\u200BAN"])), true);
  assert.equal(isPersonsField(wrote(["Card", "Hold\u00ADer name"])), true);
  assert.equal(isPersonsField(wrote([`${"Tell us more. ".repeat(70)}Start\u2060date`])), true);
  assert.equal(isPersonsField(wrote("unread")), true);
  assert.equal(isPersonsField(wrote(["Start date", ":", "Pick a day"])), false);
  assert.equal(isPersonsField(wrote([])), false);
});

void test("blank Braille, which draws as a space no reading takes for one, is the person's", () => {
  assert.deepEqual(
    agents([
      named("Date\u2800of\u2800birth"),
      named("Bank\u2800", list),
      named("Number\u2800", { groups: ["Passport"] }),
    ]),
    [],
  );
});

void test("an Arabic vowel written apart from a letter, which NFKC parts from the word with a space, is the person's beside a Latin letter", () => {
  const apart = [
    "FE70",
    "FE72",
    "FE74",
    "FE76",
    "FE78",
    "FE7A",
    "FE7C",
    "FE7E",
    "FC5E",
    "FC5F",
    "FC60",
    "FC61",
    "FC62",
    "FC63",
  ];
  assert.deepEqual(
    agents(apart.map((hex) => named(`City${String.fromCodePoint(Number.parseInt(hex, 16))}`))),
    [],
  );
  assert.deepEqual(
    agents([named("Card\uFE76's name"), named("Passport\uFE76-No"), named("D\uFE76.O.B.")]),
    [],
  );
});

void test("a sign Arabic writes is the person's inside a Latin word, as its comma, and the tail fragment beside one", () => {
  const signs = ["060C", "061B", "061F", "FD3E", "FD3F", "204F", "2E41"];
  assert.deepEqual(
    agents(
      signs.map((hex) => named(`Pass${String.fromCodePoint(Number.parseInt(hex, 16))}port number`)),
    ),
    [],
  );
  assert.deepEqual(agents([named("Pass\uFE73port number"), named("City\uFE73")]), []);
});

void test("a run of Arabic signs, digits, vowels or tatweels inside a Latin word is the person's", () => {
  const names = [
    "Pass\u060C\u060Cword",
    "IB\u060C\u060CAN",
    "Pass\u061B\u061Bword",
    "Pass\u061F\u061Fword",
    "Pass\uFD3E\uFD3Fword",
    "IB\u060C\u0661\u060CAN",
    "Pass\u060C\u064E\u060Cword",
    "Pass\u060C\u0640\u060Cword",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
});

void test("a sign or digit Arabic writes that Unicode gives no script of its own is the person's beside a Latin letter, but the Arabic comma, semicolon and question mark", () => {
  const names = [
    "City\uFD3E",
    "\uFD3FCity",
    "City\u204F",
    "City\u2E41",
    "City\u{102E0}",
    "City\u{102E1} code",
    "\uFD3ECard\uFD3F number",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
  const stops = ["City\u060C", "City\u061B", "City\u061F"];
  assert.deepEqual(agents(stops.map((name) => named(name))), stops);
});

void test("an Arabic vowel written apart from a letter is the person's beside a letter NFKC turns into a Latin one", () => {
  const names = [
    "Cit\u{1D432}\uFE76",
    "Cit\u{1D432}\uFC5E",
    "Car\u{1D41D}\uFE76's name",
    "\u{1D403}\uFE76.O.B.",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
});

void test("an Arabic vowel written apart from a letter is the person's beside a sign NFKC writes with Latin letters", () => {
  const names = ["\u2116\uFE76", "\u2100\uFE76", "S\u33CC\uFE76", "Card\u2122\uFE76 name"];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
});

void test("a word whose letters come from two scripts is the person's, as a Cyrillic or Greek letter inside a Latin word", () => {
  const names = [
    "\u0420\u0430ssport number",
    "P\u0430ssword",
    "\u0399BAN",
    "\u13AAccount number",
    "\uA4D1assport",
    "Bank na\u0928e",
    "\u0399\u0412\u0391\u039D",
    "\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0420\u0631\u0648\u0631",
    // The owner's cost, as Question 95 gives it.
    "Size in 5\u03BCm",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
  assert.deepEqual(
    agents([
      named("Number", { groups: ["P\u0430ssport"] }),
      named("Notes", { placeholder: "Date of b\u0456rth" }),
      named("Size in 5\u00B5m"),
    ]),
    [],
  );
});

void test("a word of one script, Arabic letters beside Latin ones, Japanese and Korean, and words of two scripts apart, are not", () => {
  const names = [
    "\u0413\u043E\u0440\u043E\u0434",
    "\u038C\u03BD\u03BF\u03BC\u03B1",
    "City (\u041C\u043E\u0441\u043A\u0432\u0430)",
    "Pick \u03B1 or \u03B2",
    "LinkedIn\u0631\u0627\u0628\u0637",
    "\u6771\u4EAC\u30BF\u30EF\u30FC",
    "\u98DF\u3079\u308B",
    "\uD55C\uAD6D\u8A9E",
    // A cost of Question 96 until the owner's answer of 2026-12-23.
    "T\u30B7\u30E3\u30C4 size",
    "Re\u0301sume\u0301",
    "\u{1D402}\u{1D422}ty",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), names);
});

void test("a letter or spacing modifier of the phonetic blocks is the person's, as U+02BB or U+02BC between words", () => {
  const names = [
    "\u1D18assport",
    "C\u0251rd number",
    "Bank\u02BBaccount",
    "Bank\u02BCaccount",
    "Card\u02B9s name",
    "Pass\uA78Cword",
    "\uAB31ccount",
    "Bank \u1D43ccount",
    "Hawai\u02BBi",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
});

void test("a mark of the Quran's, or another script's mark on an Arabic letter, is the person's", () => {
  const names = [
    "\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0610\u0631\u0648\u0631",
    "\u0631\u0642\u0645 \u0627\u0644\u062C\u0648\u0627\u0632\u06D6",
    "\u0631\u0642\u0645 \u0610\u0627\u0644\u062C\u0648\u0627\u0632",
    "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u0645\u064A\u0301\u0644\u0627\u062F",
    "\u0627\u0644\u0628\u0646\u064E\u0301\u0643",
    "\u0627\u0644\u0628\uFF9E\u0646\u0643",
    "\u0627\u0644\u0640\u06DA\u0628\u0646\u0643",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), []);
});

void test("Arabic's vowels, shadda, hamza and madda on its letters are not", () => {
  const names = [
    "\u0627\u0644\u0627\u0650\u0633\u0652\u0645\u064F",
    "\u0627\u0653\u0645\u0627\u0644",
    "\u0647\u0670\u0630\u0627",
    "\u0645\u064A\u0654\u0629",
    "\u0627\u0644\u0645\u0651\u064E\u062F\u064A\u0646\u0629",
  ];
  assert.deepEqual(agents(names.map((name) => named(name))), names);
});

void test("a question whose joined words may ask for a private thing, or are of a language no table reads, is odd to ask", () => {
  const joiner = "\u200C";
  const odd = [
    "Tell us\u200B",
    `رمز${joiner}عبورتان چیست؟`,
    `شماره${joiner}حسابتان چیست؟`,
    `وشەی نهێنی${joiner}ت چییە؟`,
  ];
  for (const text of odd) assert.equal(oddToAsk(text), true, text);
  const plain = [
    "Why this job?",
    "What size of Tシャツ do you wear?",
    `چرا این شغل را می${joiner}خواهید؟`,
  ];
  for (const text of plain) assert.equal(oddToAsk(text), false, text);
});

/** Whether a list with no name that holds `words` is the person's, with `beside` written beside it. */
const holding = (beside: string | undefined, ...words: readonly string[]) =>
  isPersonsField({
    name: "",
    role: "combobox",
    inside: words,
    ...(beside === undefined ? {} : { beside }),
  });

void test("the words inside a list count together, and are an answer beside a question", () => {
  assert.equal(holding(undefined, "Year of", "birth"), true);
  assert.equal(holding(undefined, "تاريخ", "الميلاد"), true);
  assert.equal(holding("Birth", "Year"), true);
  assert.equal(holding("Passport", "Number"), true);
  assert.equal(holding("About you", "Date of birth"), true);
  assert.equal(holding("Industry", "Bank"), false);
  assert.equal(holding("القطاع", "بنك"), false);
  assert.equal(holding(undefined, "Bank"), true);
  assert.equal(holding("Trade", "Oak doors"), false);
});
