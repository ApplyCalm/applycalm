// Whether a button says that the form goes on, by where it leads (src/arrived-in/goes-on.ts): to
// any part of an application it does, to a home page, the jobs, an account or a list it does not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARRIVED_IN } from "../src/arrived-in.ts";
import { outcomeOf, type PageSaid } from "../src/outcome.ts";
import { WESTERN } from "./arrived-cases.ts";
import { WORLD } from "./arrived-cases-world.ts";
import { GOALS } from "./arrived-goals.ts";

const page = (text: string, buttons: readonly string[] = []): PageSaid => ({
  text,
  fields: [],
  password: false,
  file: false,
  invalid: false,
  buttons,
});
const THANKS = "Thank you for applying.";
const CASES = { ...WESTERN, ...WORLD };
const RECEIPTS: Readonly<Record<string, string>> = { en: THANKS, ar: "تم استلام طلبك بنجاح." };
const formOf = (pressed: string): PageSaid => ({
  ...page("Obstgasse", [pressed]),
  fields: ["a", "b", "c"],
  file: true,
  pressed,
});

void test("every language has its goals", () => {
  const codes = ["en", "ar", ...Object.keys(ARRIVED_IN)];
  assert.deepEqual(Object.keys(GOALS).toSorted(), codes.toSorted());
});

for (const [code, { on, ends }] of Object.entries(GOALS)) {
  const said = CASES[code];
  const receipt = said?.arrived[0] ?? RECEIPTS[code] ?? "";
  const beside = (button: string) =>
    outcomeOf(formOf(said?.sendApplication ?? "Submit application"), page(receipt, [button]));

  void test(`${code}: a button to a part of the application leaves the person asked`, () => {
    assert.deepEqual(
      on.filter((name) => beside(name) !== "unclear"),
      [],
    );
  });

  void test(`${code}: a button to a place that ends the form changes nothing`, () => {
    assert.deepEqual(
      ends.filter((name) => beside(name) !== "applied"),
      [],
    );
  });
}

const besideThanks = (name: string) =>
  outcomeOf(formOf("Submit application"), page(THANKS, [name]));

void test("a button that says next and then what comes is a step, and other buttons are none", () => {
  for (const name of [
    "Next: Assessment",
    "Weiter: Fragebogen",
    "Suivant : documents",
    "次へ：アンケート",
    "Continue application",
    "Bewerbung fortsetzen",
    "继续申请",
    "Продолжить заполнение заявки",
    "Lanjutkan lamaran saya",
  ])
    assert.equal(besideThanks(name), "unclear", name);
  for (const name of [
    "Close",
    "Go back",
    "Lees verder",
    "Weitere Stellen",
    "Voir plus",
    "Contact us",
    "ติดต่อเรา",
    "เข้าสู่ระบบ",
    "वापस जाएं",
    "뒤로 이동",
  ])
    assert.equal(besideThanks(name), "applied", name);
});
