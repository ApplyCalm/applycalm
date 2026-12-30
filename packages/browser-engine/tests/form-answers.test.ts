// Which page of a tab answers a form, so no other tab loads its address and sends the form again
// (ARCHITECTURE §4.1), and which load of a frame a form began.
import assert from "node:assert/strict";
import { test } from "node:test";
import { formAnswers, formLoads } from "../src/form-answers.ts";

const TAB = 1;
const MAIN = 10;
const INSIDE = 11;
const FORM = "https://maple.example/apply";
const ANSWER = "https://maple.example/results?name=Rana";

/** A tab that shows the form of `FORM`. */
function shows() {
  const answers = formAnswers();
  answers.came(TAB, FORM, undefined);
  return answers;
}

void test("the answer to a form gives the page before it, and any other page itself", () => {
  const answers = shows();
  assert.equal(answers.again(TAB, FORM), FORM);
  answers.came(TAB, ANSWER, "GET");
  assert.equal(answers.again(TAB, ANSWER), FORM);
  // The next step answers too, so the first page of the form is the one to open.
  answers.came(TAB, "https://maple.example/step-2", "POST");
  assert.equal(answers.again(TAB, "https://maple.example/step-2"), FORM);
  answers.came(TAB, "https://maple.example/jobs/5", undefined);
  assert.equal(
    answers.again(TAB, "https://maple.example/jobs/5"),
    "https://maple.example/jobs/5",
    "a link from there leads to a page of its own",
  );
  // Back shows the answer again.
  answers.came(TAB, ANSWER, undefined);
  assert.equal(answers.again(TAB, ANSWER), FORM);
});

void test("the answer stays one as its script changes the address, and in no other tab", () => {
  const answers = shows();
  answers.came(TAB, ANSWER, "GET");
  answers.moved(TAB, `${ANSWER}&page=1`);
  assert.equal(answers.again(TAB, `${ANSWER}&page=1`), FORM);
  assert.equal(answers.again(2, ANSWER), ANSWER);
  answers.forget(TAB);
  assert.equal(answers.again(TAB, ANSWER), ANSWER);
});

void test("an answer with no page before it, or at the address the form carried its fields to, opens nothing", () => {
  const answers = formAnswers();
  answers.came(TAB, ANSWER, "GET");
  assert.equal(answers.again(TAB, ANSWER), undefined);
  // A site that answers at the form's own address shows the empty form there when asked again.
  answers.came(2, FORM, undefined);
  answers.came(2, FORM, "POST");
  assert.equal(answers.again(2, FORM), FORM);
  answers.came(3, ANSWER, undefined);
  answers.came(3, ANSWER, "GET");
  assert.equal(answers.again(3, ANSWER), undefined);
});

void test("an emptied tab remembers no answer of the page before", () => {
  const answers = shows();
  answers.came(TAB, ANSWER, "GET");
  answers.came(TAB, "about:blank", undefined);
  answers.came(TAB, ANSWER, undefined);
  assert.equal(answers.again(TAB, ANSWER), ANSWER);
});

void test("a load is a form's when the frame that began it had just read one", () => {
  const loads = formLoads();
  loads.starts(MAIN, MAIN, 0);
  assert.equal(loads.of(MAIN), undefined);
  loads.reads(INSIDE, 1000);
  loads.starts(MAIN, INSIDE, 1010);
  assert.equal(loads.of(MAIN), "GET", "a form in a frame can load the whole tab");
  loads.posts(MAIN);
  assert.equal(loads.of(MAIN), "POST");
  // Each reading tells of one load, and a page that read a form long ago sends none with a link.
  loads.starts(MAIN, INSIDE, 1020);
  assert.equal(loads.of(MAIN), undefined);
  loads.reads(MAIN, 2000);
  loads.starts(MAIN, MAIN, 4000);
  assert.equal(loads.of(MAIN), undefined);
});

void test("a frame that left keeps neither its load nor an old reading, and the others keep theirs", () => {
  const loads = formLoads();
  loads.reads(INSIDE, 1000);
  loads.starts(INSIDE, INSIDE, 1010);
  loads.reads(MAIN, 1020);
  loads.starts(MAIN, MAIN, 1030);
  loads.gone(INSIDE);
  assert.deepEqual([loads.of(INSIDE), loads.of(MAIN)], [undefined, "GET"]);
  // A frame can leave as soon as its form is on its way to another one.
  loads.reads(INSIDE, 2000);
  loads.gone(INSIDE);
  loads.starts(MAIN, INSIDE, 2010);
  assert.equal(loads.of(MAIN), "GET");
  loads.reads(INSIDE, 3000);
  loads.reads(20, 4001);
  // Told with an earlier time than the reading before it, so only a reading still kept can count.
  loads.starts(MAIN, INSIDE, 4000);
  assert.equal(loads.of(MAIN), undefined);
});

void test("a form that opens a tab of its own loads there, though Electron names no frame", () => {
  const loads = formLoads();
  const NEW = 20;
  loads.reads(MAIN, 1000);
  loads.passes([MAIN, INSIDE], NEW);
  loads.starts(NEW, undefined, 1010);
  assert.equal(loads.of(NEW), "GET");
  loads.passes([MAIN, INSIDE], NEW);
  loads.starts(NEW, undefined, 1020);
  assert.equal(loads.of(NEW), undefined, "a link that opens one next is no form");
});

void test("the newest form any frame read is the one that opened the tab", () => {
  const loads = formLoads();
  const NEW = 20;
  loads.reads(INSIDE, 1000);
  loads.reads(MAIN, 3000);
  loads.passes([MAIN, INSIDE], NEW);
  loads.starts(NEW, undefined, 3010);
  assert.equal(loads.of(NEW), "GET");
  loads.starts(NEW, INSIDE, 3020);
  assert.equal(loads.of(NEW), undefined, "each reading tells of one load");
});
