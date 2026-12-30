// A name asked for as it is on an ID is the agent's, as the owner chose on 2026-12-25, and all else
// asked for so stays the person's (README; ARCHITECTURE §4.4). Made-up labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cpuMs } from "./speed.ts";
import { DOCUMENTS, NAMES, RUN_DOCUMENTS, RUN_NAMES } from "../../src/guard/name-as-on-words.ts";
import { phrasesOf } from "../../src/guard/languages/shape.ts";
import { nameAsOn } from "../../src/guard/name-as-on.ts";
import { isPersonsField, type OddWords } from "../../src/guard/odd.ts";
import { isSensitive } from "../../src/guard/sensitive.ts";
import { fewestMs, shown, speedTest, within } from "./speed.ts";

const box = (name: string, more: Partial<OddWords> = {}): OddWords => ({
  name,
  role: "textbox",
  ...more,
});
/** Those of `names` left to the agent as a text box. */
const agents = (names: readonly string[]) => names.filter((name) => !isPersonsField(box(name)));

const AS_ON_ID = [
  "Nama Sesuai KTP",
  "Nama Lengkap (sesuai KTP) *",
  "Name (as on Aadhaar card)",
  "Full name as shown on your ID card",
  "Full Name (as it appears on your government-issued ID)",
  "Last name as per National ID",
  "Name as per NRIC:",
  "Nama penuh seperti dalam kad pengenalan",
  "Nome completo conforme CPF",
  "الاسم كما هو في بطاقة الرقم القومي",
  "नाम (आधार कार्ड के अनुसार)",
  "Họ và tên (theo CCCD)",
  "Name as per KTP",
  "Nama sesuai e-KTP",
  "Name laut Reisepass",
  "Naam volgens identiteitskaart",
  "Namn enligt pass",
  "Imię i nazwisko zgodnie z dowodem osobistym",
  "Nome de acordo com o CPF",
  "Full name according to ID card",
  "Name as on passport or national ID",
  "姓名（与身份证一致）",
  "姓名如身份证",
  "ชื่อ-นามสกุล (ตามบัตรประชาชน)",
  "ชื่อ-นามสกุล (ตามบัตรประจำตัวประชาชน)",
];

void test("a name as it is on an ID is the agent's, in each language and with or without brackets", () => {
  assert.deepEqual(agents(AS_ON_ID), AS_ON_ID);
});

void test("any space between a name and as on an ID reads as one, and lets nothing else in", () => {
  // A no-break space, a narrow one, a wide one, a tab and a line's end.
  for (const space of ["\u00A0", "\u202F", "\u3000", "\t", "\n"]) {
    const spaced = (names: readonly string[]) => names.map((name) => name.replaceAll(" ", space));
    const names = spaced(["Nama Sesuai KTP", "Full name as shown on your ID card"]);
    assert.deepEqual(agents(names), names);
    const theirs = ["Alamat Sesuai KTP", "Birth name as on ID card", "Name as on ID card number"];
    assert.deepEqual(agents(spaced(theirs)), []);
    // A placeholder that names the box is the same words, so what stands around it still counts.
    const [named = "", long = ""] = spaced(["Nama Sesuai KTP", "Nama lengkap sesuai dengan KTP"]);
    assert.equal(isPersonsField(box(named, { placeholder: named })), false);
    const area = { tag: "textarea", placeholder: long };
    assert.equal(isPersonsField(box(long, area)), false);
    assert.equal(isPersonsField(box(long, { ...area, beside: "Nomor" })), true);
    assert.equal(isPersonsField(box(long, { ...area, groups: ["Nomor"] })), true);
  }
});

void test("anything but a name as it is on an ID stays the person's", () => {
  assert.deepEqual(
    agents([
      "Alamat Lengkap (Sesuai KTP)",
      "Address as on ID card",
      "Full address (as per Aadhaar card)",
      "Birth name as on ID card",
      "Birth name (as on Aadhaar card)",
      "Mother's name as on ID card",
      "Number as on ID card",
      "Date as on ID card",
      "Nomor sesuai KTP",
      "Nama bank sesuai KTP",
      "Name and address as on ID card",
      "Name and number as on ID card",
      "地址（与身份证一致）",
      "ที่อยู่ (ตามบัตรประชาชน)",
    ]),
    [],
  );
});

void test("a name stays the person's where its tail says more than the document", () => {
  assert.deepEqual(
    agents([
      "Name as per NRIC number",
      "Name as on ID card number",
      "Name as on ID card and date of birth",
      "Name as on ID card, date of birth",
      "Name (as on ID card) and number",
      "Name (as on ID card), valid until",
      "Name as on ID card issued by",
      "Nama sesuai KTP, tanggal terbit",
      "Nama sesuai nomor KTP",
      "Name as on Aadhaar card 1234",
      "Name as on Aadhaar card not passport",
      "Tên theo số CCCD",
      "姓名（与身份证号一致）",
      "姓名（与身份证一致）及号码",
    ]),
    [],
  );
});

void test("a name stays the person's where its tail numbers a document, or joins a second thing to it", () => {
  const names = [
    "Name laut Reisepass / Reisepassnummer",
    "Name laut Reisepassnummer",
    "Name (wie Ausweis-Nummer)",
    "Name wie Ausweis-Nr",
    "Naam volgens paspoortnummer",
    "Namn enligt identitetskortnummer",
    "Navn som id-kortnummer",
    "Nom (comme passeport/numéro)",
    "Nom comme passeport n°",
    "Nome conforme CPF no.",
    "Nama sesuai No KTP",
    "Nama sesuai no. KTP",
    "Name as per No KTP",
    "Nombre como aparece en el DNI y número",
    "Họ và tên (theo CMND/CCCD)",
    "Name as on ID card/passport",
    "Name as on ID card, passport",
    "Name as on ID card & passport",
    "Name as on ID card + passport",
    "Name as on ID card and passport",
    "Name as on ID card - passport",
    "Name as on ID-passport",
    "姓名（与身份证和护照一致）",
    "姓名（与身份证、护照一致）",
    "성명 (여권과 신분증과 동일)",
    "氏名（パスポートと運転免許証と同じ）",
  ];
  assert.deepEqual(
    names.filter((name) => nameAsOn(name) !== undefined),
    [],
  );
  assert.deepEqual(agents(names.filter((name) => isSensitive({ name }))), []);
});

void test("a card of no kind is no ID, so the rule for a name as on an ID leaves its field as it is", () => {
  const names = [
    "الاسم كما يظهر على البطاقة",
    "الاسم كما هو على بطاقتك",
    "Nama sesuai kartu",
    "Nama seperti pada kad",
    "Name as on card",
    "Name wie auf der Karte",
    "Nom comme sur la carte",
    "Nombre como aparece en la tarjeta",
    "Nome como está no cartão",
    "Имя как на карте",
    "नाम (कार्ड के अनुसार)",
    "姓名（与卡一致）",
    "نام مطابق کارت",
  ];
  assert.deepEqual(
    names.filter((name) => nameAsOn(name) !== undefined),
    [],
  );
  // The guard's other words decide on each, and they know a card of no kind in Arabic alone.
  assert.equal(isPersonsField(box("الاسم كما يظهر على البطاقة")), true);
});

void test("a name beside a document, with no word that says as on it, stays the person's", () => {
  assert.deepEqual(
    agents([
      "Name (KTP)",
      "Name, ID card number",
      "Nama KTP",
      "姓名和身份证",
      "姓名与身份证",
      "姓名（身份证）",
      "Name as it appears on your credit card",
      "Name as on card",
      "Name as on bank account",
    ]),
    [],
  );
});

void test("the rule is for a text box alone, with no other private words around it", () => {
  const name = "Nama Sesuai KTP";
  assert.equal(
    isPersonsField(box(name, { tag: "input", type: "text", groups: ["Data diri"] })),
    false,
  );
  assert.equal(isPersonsField(box(name, { tag: "TEXTAREA" })), false);
  // Some forms name such a box by its placeholder alone, which is then its name too.
  assert.equal(isPersonsField(box(name, { placeholder: name })), false);
  assert.equal(isPersonsField(box(name, { placeholder: `${name} *` })), true);
  assert.equal(isPersonsField(box(name, { placeholder: " Nama  Sesuai KTP " })), false);
  const inside = "Full name (as on ID card)";
  for (const beside of ["Number", "Document number", "Date", "Issue date"])
    assert.equal(isPersonsField(box(inside, { placeholder: inside, beside })), true, beside);
  for (const group of ["Number", "Document number", "Nomor", "Date"])
    assert.equal(
      isPersonsField(box(inside, { placeholder: inside, groups: [group] })),
      true,
      group,
    );
  assert.equal(isPersonsField(box(name, { placeholder: name, groups: ["Data diri"] })), false);
  const long = "Nama lengkap sesuai dengan KTP";
  const area = box(long, { tag: "textarea", placeholder: long });
  assert.equal(isPersonsField(area), false);
  assert.equal(isPersonsField({ ...area, beside: "Nomor" }), true);
  // A label beside it that the page doesn't tie to the box names it too.
  for (const [beside, isTheirs] of [
    ["Nama Lengkap", false],
    ["Tanggal Lahir", true],
    ["Nomor KTP", true],
    ["Paspor", true],
    ["Nomor", true],
    ["Nomor Dokumen", true],
    ["Reference", true],
    [name, true],
  ] as const) {
    assert.equal(isPersonsField(box(name, { placeholder: name, beside })), isTheirs, beside);
  }
  const theirs: readonly OddWords[] = [
    { name },
    box(name, { role: "combobox", tag: "select" }),
    box(name, { role: "checkbox" }),
    box(name, { type: "date" }),
    box(name, { type: "password" }),
    box(name, { autocomplete: "cc-name" }),
    box(name, { placeholder: "Nomor KTP" }),
    box(name, { groups: ["Paspor"] }),
    box(name, { groups: ["Kartu identitas"] }),
    box(name, { groups: ["Date of birth"] }),
    box(name, { groups: [name] }),
    box(name, { beside: "Nomor KTP" }),
    box(name, { beside: name }),
    box(name, { under: "Kartu identitas" }),
    box(name, { written: "unread" }),
    box(name, { written: ["Nama\u200B Sesuai KTP"] }),
    box("Nam\u0430 Sesuai KTP"),
  ];
  assert.deepEqual(
    theirs.filter((field) => !isPersonsField(field)),
    [],
  );
});

void test("a placeholder that asks for anything else as on an ID stays the person's", () => {
  const theirs = ["Alamat Sesuai KTP", "Nomor sesuai KTP", "Date as on ID card", "NIK", "Nama KTP"];
  assert.deepEqual(
    theirs.filter((text) => !isPersonsField(box(text, { placeholder: text }))),
    [],
  );
  const named = box("Nama Sesuai KTP", { placeholder: "Nama Sesuai KTP", groups: ["Paspor"] });
  assert.equal(isPersonsField(named), true);
});

void test("a pile of marks beside a name box is judged at once", () => {
  const name = "Nama Sesuai KTP";
  const beside = `a${"\u0315\u0300".repeat(20_000)}`;
  const start = cpuMs();
  assert.equal(isPersonsField(box(name, { placeholder: name, beside })), true);
  assert.ok(cpuMs() - start < 250);
});

void test("a long text is a sentence, and a name the guard leaves to the agent needs no such rule", () => {
  const long = `Name as on ID card ${"or passport ".repeat(20)}`;
  assert.equal(isPersonsField(box(long)), isSensitive({ name: long }));
  assert.equal(nameAsOn(long), undefined);
  assert.equal(nameAsOn("Full name as per passport"), undefined);
  assert.equal(isPersonsField(box("Full name as per passport")), false);
  assert.equal(nameAsOn("Full name as per NRIC"), "Full name");
});

const took = (name: string) => fewestMs(() => nameAsOn(name), shown(name));

speedTest(
  "the marks after a name are passed over in time that grows with their count alone",
  20,
  () => {
    for (const mark of ["\t", "*", " ✱"]) {
      const [short, long] = [10_000, 40_000].map((size) => `Name${mark.repeat(size)}!`);
      within(took(long ?? ""), 4 * took(short ?? ""), 20, shown(long));
    }
  },
);

void test("no name of the list asks for a private thing by itself, and no document of the list is a name", () => {
  const names = [...NAMES, ...RUN_NAMES].flatMap(phrasesOf);
  const documents = [...DOCUMENTS, ...RUN_DOCUMENTS].flatMap(phrasesOf);
  assert.deepEqual(
    names.filter((name) => isSensitive({ name }) || documents.includes(name)),
    [],
  );
});
