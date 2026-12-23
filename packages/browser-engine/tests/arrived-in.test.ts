// Whether a page in one of the languages of src/arrived-in says that an application arrived
// (outcome.ts), with the same strictness as in English and Arabic: words that deny it, a draft, a
// condition and a form that goes on leave the person asked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARRIVED_IN } from "../src/arrived-in.ts";
import { type PageSaid, outcomeOf, pressSends, pressSubmits } from "../src/outcome.ts";
import { type ArrivedCase, WESTERN } from "./arrived-cases.ts";
import { WORLD } from "./arrived-cases-world.ts";

const CASES: readonly (readonly [string, ArrivedCase])[] = Object.entries({ ...WESTERN, ...WORLD });

const page = (text: string, more: Partial<PageSaid> = {}): PageSaid => ({
  text,
  fields: [],
  password: false,
  file: false,
  invalid: false,
  buttons: [],
  ...more,
});
const formOf = (pressed: string) =>
  page("Obstgasse", { fields: ["a", "b", "c"], file: true, buttons: [pressed], pressed });

void test("every language of the tables has its cases", () => {
  assert.deepEqual(CASES.map(([code]) => code).toSorted(), Object.keys(ARRIVED_IN).toSorted());
});

for (const [code, said] of CASES) {
  const after = (text: string, more: Partial<PageSaid> = {}) =>
    outcomeOf(formOf(said.sendApplication), page(text, more));

  void test(`${code}: a page that says the application arrived is applied`, () => {
    assert.deepEqual(
      said.arrived.filter((text) => after(text) !== "applied"),
      [],
    );
    // A page of thanks that keeps a menu, a search and a link home.
    const [thanks = ""] = said.arrived;
    assert.equal(after(`Obstgasse\n${thanks}\ninfo@example.com`), "applied");
  });

  void test(`${code}: words that deny it, a draft, a condition and a promise are unclear`, () => {
    const { notReceived, failed, draft, once, willBe, confirmEmail } = said;
    const alone = { notReceived, failed, draft, once, willBe, confirmEmail };
    for (const [meaning, text] of Object.entries(alone))
      assert.equal(after(text), "unclear", `${meaning}: ${text}`);
  });

  void test(`${code}: thanks beside a denial, an unfinished step or a list tells nothing`, () => {
    const [thanks = ""] = said.arrived;
    const { notReceived, failed, draft, confirmEmail, interview } = said;
    for (const [meaning, text] of Object.entries({
      notReceived,
      failed,
      draft,
      confirmEmail,
      interview,
      step: "2 / 3",
    }))
      assert.equal(after(`${thanks}\n${text}`), "unclear", `${meaning}: ${text}`);
    assert.equal(after(`${thanks.replace(/[.!！。।۔]$/, "")}?`), "unclear", "a question");
    assert.equal(after(thanks, { buttons: [said.next] }), "unclear", said.next);
    assert.equal(after(thanks, { buttons: [said.sendApplication] }), "unclear");
    const again = { ...formOf(said.sendApplication), text: thanks };
    assert.equal(outcomeOf(again, page(thanks)), "unclear", "words that were there before");
  });

  void test(`${code}: the button that sends the form is told from the one that moves it on`, () => {
    assert.equal(pressSubmits(formOf(said.sendApplication)), true, said.sendApplication);
    assert.equal(pressSubmits(formOf(said.next)), false, said.next);
    assert.equal(pressSends(formOf(said.next)), true, said.next);
    const [thanks = ""] = said.arrived;
    assert.equal(outcomeOf(formOf(said.next), page(thanks)), "unclear");
  });
}

void test("a language with no table still asks the person", () => {
  const form = formOf("Tuma maombi");
  assert.equal(outcomeOf(form, page("Asante kwa maombi yako")), "unclear");
});
