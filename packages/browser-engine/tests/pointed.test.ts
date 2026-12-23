import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fieldAgain, fieldsIn } from "../src/pointed.ts";

const PAGE = "http://127.0.0.1:4173/apply?step=1#top";
const AT = "http://127.0.0.1:4173/apply";

const FORM = `- generic [ref=e1]:
  - heading "Baker" [level=1] [ref=e2]
  - textbox "City *" [ref=e3]: Lisbon
  - text: Where do you live?
  - textbox "Type your response" [ref=e4]
  - radiogroup "May you work here?" [ref=e5]:
    - radio "Yes" [checked] [ref=e6]
    - radio "No" [ref=e7]
  - group "Schools" [ref=e8]:
    - textbox "School" [ref=e9]
    - textbox "School" [ref=e10]
  - combobox "Country" [expanded] [ref=e11]:
    - textbox [ref=e12]
    - listbox [ref=e13]:
      - option "Portugal" [ref=e14]
  - textbox "Hidden trap"
  - button "Submit application" [ref=e15]`;

const fields = (tree = FORM, beside = new Map<string, string>()) => fieldsIn(tree, PAGE, beside);
const named = (ref: string, tree = FORM) => {
  const found = fields(tree).find((each) => each.ref === ref);
  assert.ok(found, `no field at ${ref}`);
  return found.field;
};

void describe("the fields a person can point at", () => {
  void it("names a field by its question and its kind, and says nothing of what it holds", () => {
    assert.deepEqual(named("e3"), { question: "City *", kind: "textbox", nth: 1, of: 1, page: AT });
    assert.equal(JSON.stringify(fields()).includes("Lisbon"), false);
  });

  void it("names a field by the words beside it when its own only say how to answer", () => {
    assert.equal(named("e4").question, "Where do you live?");
  });

  void it("gives an answer its question as its group, and the question itself as a field", () => {
    const yes = { question: "Yes", kind: "radio", group: "May you work here?" };
    assert.deepEqual(named("e6"), { ...yes, nth: 1, of: 1, page: AT });
    assert.equal(named("e5").question, "May you work here?");
    assert.equal(
      fields().some(({ ref }) => ref === "e8"),
      false,
    );
  });

  void it("counts the fields that read the same", () => {
    assert.deepEqual([named("e9").nth, named("e10").nth, named("e10").of], [1, 2, 2]);
  });

  void it("leaves out the parts of a list and what nothing can be done with", () => {
    const refs = fields().map(({ ref }) => ref);
    assert.deepEqual(refs, ["e3", "e4", "e5", "e6", "e7", "e9", "e10", "e11", "e15"]);
  });

  void it("names a button that shows an answer by the words beside it", () => {
    const tree = `- text: Degree\n- button "Master" [ref=e2]`;
    const [degree] = fields(tree, new Map([["e2", "Degree"]]));
    assert.equal(degree?.field.question, "Degree");
    assert.equal(JSON.stringify(degree).includes("Master"), false);
  });

  void it("says nothing in place of a value the read hid, and cuts a long question", () => {
    const tree = `- textbox "Date of birth [hidden]" [ref=e2]\n- textbox "${"w".repeat(300)}" [ref=e3]`;
    const [birth, why] = fields(tree);
    assert.equal(birth?.field.question, "Date of birth");
    assert.equal(why?.field.question.length, 200);
  });
});

void describe("a field told again", () => {
  void it("is found by a later read under the ref that read gives it", () => {
    const told = named("e10");
    assert.equal(fieldAgain(fields(FORM.replaceAll("ref=e", "ref=f")), told), "f10");
  });

  void it("is gone once its question, its kind or its page changed", () => {
    const told = named("e3");
    assert.equal(fieldAgain(fields(FORM.replace("City *", "Town")), told), undefined);
    assert.equal(
      fieldAgain(fields(FORM.replace('textbox "City', 'combobox "City')), told),
      undefined,
    );
    assert.equal(fieldAgain(fieldsIn(FORM, `${AT}/2`, new Map()), told), undefined);
    assert.equal(fieldAgain(fieldsIn(FORM, `${AT}?step=2`, new Map()), told), "e3");
  });

  void it("is none of several once their number changed, as nothing tells them apart", () => {
    const more = FORM.replace(
      '    - textbox "School" [ref=e9]',
      '    - textbox "School" [ref=e9]\n    - textbox "School" [ref=e19]',
    );
    assert.equal(fieldAgain(fields(more), named("e10")), undefined);
  });
});
