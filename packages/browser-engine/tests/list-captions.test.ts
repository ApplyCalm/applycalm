// What a read hides of the name of a button that opens a list, whose list only the person picks in
// (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerIn, partAtStart } from "../src/list-captions.ts";
import { askedBy, type Marks } from "../src/opens-list.ts";

const marks = (shown: string, ...labels: readonly string[]): Marks => ({
  opens: true,
  named: labels.length > 0,
  unread: false,
  shown,
  labels,
});

void test("a button named by its answer alone hides all of it", () => {
  assert.deepEqual(answerIn("Town Hall", marks("Town Hall")), ["Town Hall"]);
  assert.equal(askedBy("Town Hall", marks("Town Hall")), false);
});

void test("a label beside the answer stays, and the search for the question goes by it", () => {
  for (const [name, rest] of [
    ["Issued by Town Hall", "Town Hall"],
    ["Issued by: Town Hall", "Town Hall"],
    ["Issued by Town Hall, picked", "Town Hall, picked"],
  ] as const) {
    const said = marks("Town\n  Hall", "Issued by");
    assert.deepEqual(answerIn(name, said), [rest, "Town Hall"], name);
    assert.equal(askedBy(name, said), "Issued by", name);
  }
});

void test("a name with no label outside the button keeps only the name of a part of an ID", () => {
  const said = { ...marks("Town Hall"), named: true };
  assert.deepEqual(answerIn("Issued by Town Hall", said), ["Town Hall"]);
  assert.deepEqual(answerIn("The old Town Hall", said), ["The old Town Hall"]);
  assert.deepEqual(answerIn("Office 7 is open", said), ["Office 7 is open"]);
});

void test("a label that holds the answer tells nothing apart", () => {
  const said = marks("Town Hall", "Issued by Town Hall");
  assert.deepEqual(answerIn("Issued by Town Hall", said), ["Town Hall"]);
  assert.deepEqual(answerIn("签发机关城镇", marks("城镇", "签发机关")), ["签发机关城镇"]);
});

void test("a button with nothing picked in it hides nothing", () => {
  for (const name of [
    "Select",
    "Please select",
    "Issued by",
    "Day",
    "اختر",
    "Month of birth",
    "رقم الهوية",
  ])
    assert.deepEqual(answerIn(name, marks(name)), [], name);
  assert.deepEqual(answerIn("Issued by Select", marks("Select", "Issued by")), []);
  assert.deepEqual(answerIn("Issued by", undefined), []);
});

void test("an answer a name holds beside what the button shows is hidden, picked or not", () => {
  for (const [name, said] of [
    ["Issued by Town Hall", marks("Issued by")],
    ["Issued by Town Hall Select", marks("Select", "Issued by")],
    ["Town Hall Select", marks("Select")],
  ] as const)
    assert.deepEqual(answerIn(name, said), [name], name);
  for (const [name, said] of [
    ["Passport number Select", marks("Select", "Passport number")],
    ["Where was it issued? Select", marks("Select", "Where was it issued?")],
    ["Issued by Select", marks("Select")],
  ] as const)
    assert.deepEqual(answerIn(name, said), [], name);
});

void test("a short code that reads as a part's name in some language is an answer", () => {
  for (const code of ["AN", "NO", "Nr"]) {
    assert.deepEqual(answerIn(code, marks(code)), [code], code);
    assert.deepEqual(answerIn(`Series ${code}`, marks(code, "Series")), [code, code], code);
  }
  assert.deepEqual(answerIn("Series AN", undefined), ["Series AN"]);
  assert.deepEqual(answerIn("Series", marks("Series")), []);
  assert.deepEqual(answerIn("Date of issue Year", marks("Year", "Date of issue")), []);
});

void test("a label that holds the answer in other words is hidden with it", () => {
  const born = "Date of birth 17 May 1990";
  assert.deepEqual(answerIn(born, marks("17/05/1990", born)), [born, "17/05/1990"]);
  assert.deepEqual(answerIn(`${born} 17/05/1990`, marks("17/05/1990", born)), [
    `${born} 17/05/1990`,
  ]);
  const issued = "Issued by Town Hall";
  assert.deepEqual(answerIn(issued, marks("TH", issued)), [issued, "TH"]);
  for (const asked of ["Date of birth May?", "Issued by Town Hall?"])
    assert.deepEqual(answerIn(asked, marks("05", asked)), [asked, "05"], asked);
  // A label that only asks stays, though the button shows an answer beside it.
  const questions = ["Where was it issued?", "Date of birth?", "Select the office it is from?"];
  for (const asks of ["Issued by", "Date of birth", ...questions])
    assert.deepEqual(answerIn(asks, marks("Town Hall", asks)), ["Town Hall"], asks);
});

void test("an answer beside a question that names what it asks is hidden with it", () => {
  for (const name of ["Month of birth May", "May Month of birth", "Date of birth 17 May"])
    assert.deepEqual(answerIn(name, marks(name)), [name], name);
});

void test("a button the page tells nothing of hides all it shows", () => {
  for (const name of ["Town Hall", "17", "Number 5", "Issued by Town Hall"]) {
    assert.deepEqual(answerIn(name, undefined), [name], name);
    assert.deepEqual(answerIn(name, marks("")), [name], name);
  }
});

void test("the start of such a name still tells which part of an ID it is", () => {
  assert.equal(partAtStart("Issued by Town Hall"), "Issued by");
  assert.equal(partAtStart("Date of issue 17 May"), "Date of issue");
  assert.equal(partAtStart("Town Hall"), false);
});
