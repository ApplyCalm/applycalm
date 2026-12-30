// How the script that stands in for an agent reads a form of any site, on made-up reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { writtenFor } from "./any-answers.ts";
import { cvControlsIn, readKeepsCv } from "./any-cv.ts";
import { holdsAny } from "./any-holds.ts";
import { type AnyQuestion, anyQuestionsIn } from "./any-questions.ts";
import { asksTheSame, foundAgain, placesIn } from "./fill-any.ts";

const tree = (...lines: readonly string[]) => ["- form:", ...lines.map((one) => `  ${one}`)];
const read = (...lines: readonly string[]) => anyQuestionsIn(tree(...lines).join("\n"));
const required = (questions: readonly AnyQuestion[]) =>
  questions.filter((one) => one.required).map(({ label }) => label);
const files = (...lines: readonly string[]) =>
  cvControlsIn(tree(...lines).join("\n")).map(({ ref }) => ref);

const NEWS = '- checkbox "Send me job news by email" [ref=e3]';

void test("a last box that a button off may wait for is held, and is no question of its own", () => {
  const off = read(
    "- text: Name *",
    '- textbox "Name" [ref=e1]',
    "- text: Email *",
    '- textbox "Email" [ref=e2]',
    NEWS,
    '- button "Submit" [disabled] [ref=e4]',
  );
  assert.deepEqual(required(off), ["Name", "Email"]);
  assert.deepEqual(
    off.map(({ held }) => held),
    [false, false, true],
  );
  const on = read('- textbox "Name" [ref=e1]', NEWS, '- button "Submit" [ref=e4]');
  assert.deepEqual(
    on.map(({ held }) => held),
    [false, false],
  );
});

void test("a held box leaves the fields of a form that marks only what is optional required", () => {
  const questions = read(
    '- textbox "Name" [ref=e1]',
    '- textbox "Phone (optional)" [ref=e2]',
    '- checkbox "I agree to the terms" [ref=e3]',
    '- button "Submit" [disabled] [ref=e4]',
  );
  assert.deepEqual(required(questions), ["Name", "I agree to the terms"]);
});

void test("a word for optional marks nothing as required, in any language of the score", () => {
  for (const optional of [
    "необязательно",
    "необов'язково",
    "לא חובה",
    "non obligatoire",
    "niet verplicht",
    "không bắt buộc",
    "ไม่จำเป็น",
  ]) {
    const questions = read(
      '- textbox "Rana 1" [ref=e1]',
      `- textbox "Rana 2 (${optional})" [ref=e2]`,
      '- button "Submit" [ref=e4]',
    );
    assert.deepEqual(required(questions), ["Rana 1"], optional);
  }
});

void test("a mark belongs to the question it stands with", () => {
  const hint = read(
    "- text: Your e-mail *",
    '- textbox "Email address" [ref=e1]',
    "- text: We only use your email address to reply",
    '- textbox "Nickname" [ref=e2]',
  );
  assert.deepEqual(required(hint), ["Email address"]);
  const next = read(
    '- textbox "Name" [ref=e1]',
    "- text: Company name *",
    '- textbox "Company name" [ref=e2]',
  );
  assert.deepEqual(required(next), ["Company name"]);
  const heading = read(
    '- heading "Name *" [level=3] [ref=e5]',
    "- textbox [ref=e1]",
    '- textbox "Nickname" [ref=e2]',
  );
  assert.deepEqual(required(heading), ["Name *"]);
  const named = read(
    '- heading "Name *" [level=3] [ref=e5]',
    '- textbox "Name" [ref=e1]',
    '- textbox "Nickname" [ref=e2]',
  );
  assert.deepEqual(required(named), ["Name"]);
});

void test("a mark on the heading of a part, or on a label under its field, still counts", () => {
  const part = read(
    '- heading "About you *" [level=2] [ref=e5]',
    '- textbox "Name" [ref=e1]',
    '- textbox "Email" [ref=e2]',
  );
  assert.deepEqual(required(part), ["Name", "Email"]);
  const under = read(
    '- textbox "Name" [ref=e1]',
    "- text: Name *",
    '- textbox "Nickname" [ref=e2]',
    "- text: Nickname",
  );
  assert.deepEqual(required(under), ["Name"]);
});

void test("a CV goes in no field that asks for another paper or reads a CV in", () => {
  const letter = files(
    "- text: Resume",
    '- button "Attach" [ref=e1]',
    "- text: Cover letter",
    '- button "Choose File" [ref=e2]',
  );
  assert.deepEqual(letter, ["e1"]);
  const readsIn = files(
    '- heading "Resume" [level=2] [ref=e5]',
    '- button "Autofill from resume, upload" [ref=e1]',
  );
  assert.deepEqual(readsIn, []);
  const twice = files(
    "- text: Resume",
    '- button "Upload" [ref=e1]',
    '- button "Choose File" [ref=e2]',
  );
  assert.deepEqual(twice, ["e1", "e2"]);
  const onFile = files(
    "- paragraph: We already have your CV on file",
    '- button "Upload cover letter" [ref=e1]',
  );
  assert.deepEqual(onFile, []);
  const readsAbove = files(
    '- heading "Autofill from resume" [level=2] [ref=e5]',
    '- button "Upload" [ref=e1]',
    "- text: Resume *",
    '- button "Choose File" [ref=e2]',
  );
  assert.deepEqual(readsAbove, ["e2"]);
});

void test("words of another language answer no English or Arabic question", () => {
  const long = writtenFor("Tell us about yourself");
  assert.equal(writtenFor("Do you have experience with data pipelines?"), long);
  assert.equal(writtenFor("Alternative contact"), long);
  assert.equal(writtenFor("Data pipeline experience"), long);
  const arabic = writtenFor("حدثنا عن نفسك");
  for (const label of [
    "برنامج الدراسة",
    "المعدل التراكمي",
    "كم أشهر عملت في آخر عمل؟",
    "كم شهر عملت",
    "معدل التخرج",
  ])
    assert.equal(writtenFor(label), arabic, label);
  assert.equal(writtenFor("معدل"), "18");
  assert.equal(writtenFor("عنوان شغلی"), "Support engineer");
  assert.equal(writtenFor("xxx@xxx.xx.jp"), "rana.haddad@example.com");
  assert.equal(writtenFor("شهر محل سکونت"), "Dublin");
  assert.equal(writtenFor("Data di nascita"), "2026-06-01");
});

void test("each part of the name goes in its own field, and the whole name in one for both", () => {
  for (const whole of ["نام و نام خانوادگی", "Imię i nazwisko", "Nombre y apellidos"])
    assert.equal(writtenFor(whole), "Rana Haddad", whole);
  assert.equal(writtenFor("Vor- und Nachname"), "Rana Haddad");
  for (const given of ["Prénom", "Voornaam", "Imię"]) assert.equal(writtenFor(given), "Rana");
  assert.equal(writtenFor("نام خانوادگی"), "Haddad");
  assert.equal(writtenFor("Nachname"), "Haddad");
  assert.equal(writtenFor("Familienname *"), "Haddad");
  assert.equal(writtenFor("Vorname"), "Rana");
  assert.equal(writtenFor("Full name"), "Rana Haddad");
});

void test("an amount may show its thousands apart, but not as a fraction in a number field", () => {
  const [text, number] = read(
    '- textbox "Salary" [ref=e1]',
    '- spinbutton "Expected salary" [ref=e2]',
  );
  assert.ok(text !== undefined && number !== undefined);
  assert.equal(holdsAny(text, "4000", "4.000"), true);
  assert.equal(holdsAny(number, "4000", "4.000"), false);
  assert.equal(holdsAny(number, "4000", "4000"), true);
  assert.equal(holdsAny(number, "4000", "14000"), false);
  assert.equal(holdsAny(text, "4000", "14,000"), false);
  assert.equal(holdsAny(text, "4000", "4000 EUR"), true);
  assert.equal(holdsAny(text, "*I agree (yes)", "*I agree (yes)"), true);
  assert.equal(holdsAny(text, "4000", "4,000.00"), true);
  assert.equal(holdsAny(text, "4000", "4,000.50"), false);
  assert.equal(holdsAny(text, "4000", "4,000.5"), false);
  assert.equal(holdsAny(text, "1405-06-01", "1405/06/01"), true);
  assert.equal(holdsAny(text, "1405-06-01", "1405/06/11"), false);
});

/** What the first question of three reads shows: before its answer, just after it, and at the end. */
interface Reads {
  readonly before?: readonly string[];
  readonly once?: readonly string[];
}

/** Whether the first question of `last` holds `asked`, when its field says `shows`. */
function holdsIn(asked: string, shows: string, last: readonly string[], reads: Reads = {}) {
  const { before = last, once = last } = reads;
  const [[was], [answered], [now]] = [read(...before), read(...once), read(...last)];
  assert.ok(was !== undefined && answered !== undefined && now !== undefined);
  return holdsAny(now, asked, shows, { was, once: answered });
}

void test("an answer that only the words of the question hold is no answer", () => {
  assert.equal(holdsIn("4000", "", ['- textbox "Salary 4000" [ref=e1]']), false);
  assert.equal(holdsIn("4000", "", ["- text: Salary 4000", "- textbox [ref=e1]"]), false);
  assert.equal(
    holdsIn("Dublin", "", ['- combobox "City" [ref=e1]', "- paragraph: We are in Dublin"]),
    false,
  );
  assert.equal(
    holdsIn("Dublin", "", [
      "- text: Work in Dublin?",
      '- button "Work in Dublin? Select One" [ref=e1]',
    ]),
    false,
  );
  const starred = ["- text: Work in Dublin?*", '- button "Work in Dublin? Select One Required"'];
  const [asks, field = ""] = starred;
  assert.equal(holdsIn("Dublin", "", [asks ?? "", `${field} [ref=e1]`]), false);
});

const yes = (state: string) => [`- radio "Yes"${state} [ref=e1]`, '- radio "No" [ref=e2]'];

void test("a choice counts once it is ticked, by its own name", () => {
  assert.equal(holdsIn("Yes", "", yes("")), false);
  assert.equal(holdsIn("Yes", "", yes(" [checked]")), true);
  assert.equal(holdsIn("Yes", "Yes", yes(" [checked]")), true);
  assert.equal(holdsIn("No", "", yes(" [checked]")), false);
  assert.equal(holdsIn("Yes", "Yes", yes(" [checked=mixed]")), false);
  assert.equal(holdsIn("Yes", "", ['- radio "Yes ✓" [checked] [ref=e1]']), true);
  assert.equal(holdsIn("C", "", ['- checkbox "C++" [checked] [ref=e1]']), false);
  const other = ['- radio "Male" [ref=e1]', '- radio "Female" [checked] [ref=e2]'];
  assert.equal(holdsIn("Male", "Female", other), false);
  assert.equal(holdsIn("", "", ["- checkbox [checked] [ref=e1]", "- text: I agree"]), true);
  assert.equal(holdsIn("", "", ["- checkbox [ref=e1]", "- text: Shown as [checked]"]), false);
});

const open = (state: string) => [
  '- combobox "City" [ref=e1]:',
  `  - option "Dublin"${state} [ref=e2]`,
  '  - option "Cork" [ref=e3]',
];

void test("a list counts what it shows as picked, and none of what it only offers", () => {
  assert.equal(holdsIn("Dublin", "", open("")), false);
  assert.equal(holdsIn("Dublin", "", open(" [selected]")), true);
  assert.equal(holdsIn("Dublin", "", ['- combobox "City" [ref=e1]: Dublin']), true);
  const drawn = ["- text: Degree", '- button "Degree Bachelor Required" [ref=e1]'];
  const waits = ["- text: Degree", '- button "Degree Select One Required" [ref=e1]'];
  assert.equal(holdsIn("Bachelor", "", drawn, { before: waits }), true);
  const nameless = ['- button "Select One Required" [ref=e1]'];
  assert.equal(
    holdsIn("Bachelor", "", ['- button "Bachelor Required" [ref=e1]'], { before: nameless }),
    true,
  );
});

void test("what a list says inside an offered choice, or as a hint, is no pick", () => {
  const child = [
    '- combobox "City" [ref=e1]',
    '- option "Dublin" [ref=e2]:',
    "  - generic: Dublin",
    '- option "Item [selected]" [ref=e3]',
  ];
  const closed = ['- combobox "City" [ref=e1]'];
  assert.equal(holdsIn("Dublin", "", child, { before: closed }), false);
  assert.equal(holdsIn("Item [selected]", "", child, { before: closed }), false);
  const hint = ['- combobox "City" [ref=e1]: e.g. Dublin'];
  assert.equal(holdsIn("Dublin", "", hint), false);
  assert.equal(
    holdsIn("Dublin", "", ['- combobox "City" [ref=e1]: Dublin'], { before: hint }),
    true,
  );
});

const shift = '- combobox "Shift" [ref=e1]';
const CHIP = "- generic: 10am to 6pm";

void test("a choice the page draws beside its list counts when the answer brought it", () => {
  const before = [shift];
  const chip = [CHIP, '- button "Remove 10am to 6pm" [ref=e2]'];
  const holdsShift = (last: readonly string[], reads?: Reads) =>
    holdsIn("10am to 6pm", "", last, reads);
  assert.equal(holdsShift([...chip, shift], { before }), true);
  assert.equal(holdsShift([shift, ...chip], { before }), true);
  assert.equal(holdsShift([shift, '- button "10am to 6pm" [ref=e2]'], { before }), true);
  assert.equal(holdsShift([...chip, shift]), false);
  assert.equal(holdsShift([shift, CHIP, CHIP], { before: [shift, CHIP] }), true);
  assert.equal(holdsShift([shift, '- option "10am to 6pm" [ref=e3]'], { before }), false);
  assert.equal(holdsShift(before, { before, once: [shift, ...chip] }), false);
  const salary = '- textbox "Salary" [ref=e1]';
  assert.equal(holdsIn("4000", "", [salary, "- generic: '40.00'"], { before: [salary] }), false);
});

const country = (on: string, ...beside: readonly string[]) => [
  '- combobox "Country" [ref=e1]:',
  `  - option "Select one"${on === "" ? " [selected]" : ""}`,
  `  - option "Ireland"${on}`,
  ...beside,
  '- textbox "Name" [ref=e3]',
];

void test("a choice named beside a list that stood on it goes with the list's own", () => {
  const recent = '- button "Ireland" [ref=e2]';
  const once = country(" [selected]", recent);
  const reads = { before: country(""), once };
  assert.equal(holdsIn("Ireland", "", country("", recent), reads), false);
  assert.equal(holdsIn("Ireland", "", once, reads), true);
});

const site = (on: string) => [
  "- text: Work in Dublin? (required)",
  `- button "Work in Dublin? ${on} Required" [ref=e1]`,
];
const city = (on: string) => [
  "- text: City *",
  `- button "City (e.g. Dublin) ${on} Required" [ref=e1]`,
];

void test("a list button's question and hint are no part of its answer", () => {
  for (const list of [site, city]) {
    const reads = { before: list("Select One") };
    assert.equal(holdsIn("Dublin", "", list("Select One"), reads), false);
    assert.equal(holdsIn("Dublin", "", list("Dublin"), reads), true);
  }
});

void test("a list that was emptied does not take the choice drawn for the next one", () => {
  const second = '- combobox "Night shift" [ref=e2]';
  const reads = { before: [shift, second], once: [CHIP, shift, second] };
  assert.equal(holdsIn("10am to 6pm", "", [shift, CHIP, second], reads), false);
  assert.equal(holdsIn("10am to 6pm", "", [CHIP, shift, CHIP, second], reads), true);
});

void test("a step that asks the same words in another kind of field is a new step", () => {
  const typed = read('- textbox "Location" [ref=e1]');
  const listed = read('- combobox "Location" [ref=e2]');
  assert.equal(asksTheSame(typed, listed), false);
  assert.equal(asksTheSame(typed, read('- textbox "Location Fill this in" [ref=e1]')), true);
  assert.equal(asksTheSame(typed, read('- textbox "Location" [ref=e3]')), true);
  assert.equal(asksTheSame(typed, read('- textbox "Location of referee" [ref=e3]')), false);
  const two = read('- textbox "Name" [ref=e1]', '- textbox "Email" [ref=e2]');
  const drawnAnew = read('- textbox "Name" [ref=e8]', '- textbox "Email Fill this in" [ref=e9]');
  assert.equal(asksTheSame(two, drawnAnew), true);
});

/** What a page requires that says `words` over a field with no mark. */
const says = (words: string) =>
  required(read(`- paragraph: ${words}`, '- textbox "Mensaje" [ref=e1]'));

/** The questions of a form that shows a box for each of `names`. */
const boxes = (...names: readonly string[]) =>
  read(...names.map((name, at) => `- checkbox "${name}" [ref=e${at + 1}]`)).map(
    ({ label }) => label,
  );

void test("boxes that each agree to something are questions of their own", () => {
  const korean = ["개인정보의 수집 및 이용에 동의합니다.", "민감정보의 수집 및 이용에 동의합니다."];
  assert.deepEqual(boxes(...korean), korean);
  assert.deepEqual(boxes("I agree to the terms", "I consent to a call").length, 2);
  assert.deepEqual(boxes("Mornings", "Evenings").length, 1);
  assert.deepEqual(boxes("I agree to the terms", "I agree my data is not deleted").length, 2);
  assert.deepEqual(boxes("اوافق على الشروط", "موافق على مكالمة").length, 2);
});

void test("a box that agrees beside one that does not is one question", () => {
  assert.deepEqual(boxes("I agree", "I do not agree").length, 1);
  assert.deepEqual(boxes("I don't consent", "I consent").length, 1);
  assert.deepEqual(boxes("I consent", "I do not give consent").length, 1);
  assert.deepEqual(boxes("أوافق", "لا أوافق").length, 1);
  assert.deepEqual(boxes("موافق", "غير موافق").length, 1);
  assert.deepEqual(boxes("동의합니다", "동의하지 않습니다").length, 1);
});

void test("a page that requires only what it marks leaves the rest to choice", () => {
  assert.deepEqual(says("Todos los campos marcados con * son obligatorios"), []);
  assert.deepEqual(says("Todos los campos son obligatorios"), ["Mensaje"]);
  for (const note of [
    "Все поля, отмеченные звёздочкой, обязательны",
    "Alle Felder mit Sternchen sind Pflichtfelder",
    "No todos los campos son obligatorios",
  ])
    assert.deepEqual(says(note), [], note);
  for (const note of ["Fields marked with * are required", "* Pflichtfelder"]) {
    const under = read(
      `- heading "${note}" [level=2] [ref=e5]`,
      "- text: Name *",
      '- textbox "Name" [ref=e1]',
      '- textbox "Nickname" [ref=e2]',
    );
    assert.deepEqual(required(under), ["Name"], note);
  }
});

void test("a question about nationality in Japanese gets no country", () => {
  assert.equal(writtenFor("国籍"), "Irish");
  assert.equal(writtenFor("国"), "Ireland");
});

void test("a field that went leaves its answer to no other one of its name", () => {
  const [work, home] = ['- textbox "Email" [ref=e1]', '- textbox "Email" [ref=e2]'];
  const rows = placesIn(tree(work, home).join("\n"));
  const refsIn = (...lines: readonly string[]) =>
    foundAgain(rows, tree(...lines).join("\n")).map((place) => place?.one.controls[0].ref);
  assert.deepEqual(refsIn(work, home), ["e1", "e2"]);
  assert.deepEqual(refsIn(home), [undefined, "e2"]);
  assert.deepEqual(refsIn('- textbox "Email" [ref=e8]', '- textbox "Email" [ref=e9]'), [
    "e8",
    "e9",
  ]);
  // The second was not answered yet, and is no first one drawn anew.
  assert.deepEqual(foundAgain(rows.slice(0, 1), tree(home).join("\n")), [undefined]);
  // One drawn above them moves both, and is a question of its own.
  const [next] = foundAgain(rows, tree('- textbox "Email" [ref=e7]', work, home).join("\n"));
  assert.equal(next?.key, "Email textbox 1");
  assert.equal(next.one.controls[0].ref, "e1");
});

void test("a CV that went counts only where the page names it or a dialog covers the form", () => {
  const name = '- textbox "First name" [ref=e1]';
  const before = tree(name, "- text: Resume/CV", '- button "Attach" [ref=e2]').join("\n");
  const [control] = cvControlsIn(before);
  assert.ok(control !== undefined);
  const keeps = (...lines: readonly string[]) =>
    readKeepsCv(tree(...lines).join("\n"), { tree: before, given: { control, nth: 0 } });
  assert.equal(keeps(name, "- text: Resume/CV", "- text: cv.pdf"), true);
  assert.equal(keeps('- dialog "Read from your CV" [ref=e5]'), true);
  assert.equal(keeps(name, "- text: We cannot read it", '- button "Try again" [ref=e3]'), false);
  assert.equal(keeps(name, "- text: Resume/CV", '- button "Attach" [ref=e2]'), undefined);
});
