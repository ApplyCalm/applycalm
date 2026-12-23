// Whether a page in one of the languages of src/arrived-in says that an application arrived
// (outcome.ts), with the same strictness as in English and Arabic: words that deny it, a draft, a
// condition and a form that goes on leave the person asked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARRIVED_IN } from "../src/arrived-in.ts";
import { type PageSaid, outcomeOf, pressSends, pressSubmits } from "../src/outcome.ts";
import { type ArrivedCase, WESTERN } from "./arrived-cases.ts";
import { WORLD } from "./arrived-cases-world.ts";
import { DOUBTS } from "./arrived-doubts.ts";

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
    // A page that thanks the person too, and keeps a menu, a search and a link home.
    const [receipt = ""] = said.arrived;
    const thanked = `Obstgasse\n${DOUBTS[code]?.thanks}\n${receipt}\ninfo@example.com`;
    assert.equal(after(thanked), "applied");
  });

  void test(`${code}: words that deny it, a draft, a condition and a promise are unclear`, () => {
    const { notReceived, failed, draft, once, willBe, confirmEmail } = said;
    const alone = { notReceived, failed, draft, once, willBe, confirmEmail };
    for (const [meaning, text] of Object.entries(alone))
      assert.equal(after(text), "unclear", `${meaning}: ${text}`);
  });

  void test(`${code}: a receipt beside a denial, an unfinished step or a list tells nothing`, () => {
    const [receipt = ""] = said.arrived;
    const { notReceived, failed, draft, confirmEmail, interview } = said;
    for (const [meaning, text] of Object.entries({
      notReceived,
      failed,
      draft,
      confirmEmail,
      interview,
      step: "2 / 3",
    }))
      assert.equal(after(`${receipt}\n${text}`), "unclear", `${meaning}: ${text}`);
    assert.equal(after(`${receipt.replace(/[.!！。।۔]$/, "")}?`), "unclear", "a question");
    assert.equal(after(receipt, { buttons: [said.next] }), "unclear", said.next);
    assert.equal(after(receipt, { buttons: [said.sendApplication] }), "unclear");
    const again = { ...formOf(said.sendApplication), text: receipt };
    assert.equal(outcomeOf(again, page(receipt)), "unclear", "words that were there before");
  });

  void test(`${code}: thanks and a receipt of a file alone tell nothing`, () => {
    const { thanks = "", file = "" } = DOUBTS[code] ?? {};
    for (const text of [thanks, file, `${thanks}\n${file}`])
      assert.equal(after(text), "unclear", text);
  });

  void test(`${code}: a page that failed or waits for the person is unclear beside a receipt`, () => {
    const [receipt = ""] = said.arrived;
    const { couldNot = "", toComplete = "", verify = "", notFinished = "" } = DOUBTS[code] ?? {};
    for (const text of [couldNot, toComplete, verify, notFinished]) {
      assert.notEqual(text, "");
      assert.equal(after(text), "unclear", text);
      assert.equal(after(`${receipt}\n${text}`), "unclear", text);
    }
  });

  void test(`${code}: the button that sends the form is told from the one that moves it on`, () => {
    assert.equal(pressSubmits(formOf(said.sendApplication)), true, said.sendApplication);
    assert.equal(pressSubmits(formOf(said.next)), false, said.next);
    assert.equal(pressSends(formOf(said.next)), true, said.next);
    const [receipt = ""] = said.arrived;
    assert.equal(outcomeOf(formOf(said.next), page(receipt)), "unclear");
  });
}

void test("a language with no table still asks the person", () => {
  const form = formOf("Tuma maombi");
  assert.equal(outcomeOf(form, page("Asante kwa maombi yako")), "unclear");
});

void test("a page that still asks something of the person is unclear beside a receipt", () => {
  const waits = [
    ["fr", "Veuillez confirmer votre adresse e-mail pour l'envoyer au recruteur."],
    ["fr", "Merci de vérifier votre adresse e-mail."],
    ["fr", "Votre candidature n'est pas encore terminée."],
    ["ja", "応募を完了するには、以下の質問に回答してください。"],
    ["pl", "Aby dokończyć aplikację, odpowiedz na pytania."],
    ["zh", "要完成申请，请回答以下问题。"],
    ["de", "Bitte verifizieren Sie Ihre E-Mail-Adresse."],
    ["es", "No se ha podido enviar tu solicitud."],
    ["it", "Non è stato possibile inviare la candidatura."],
    ["pt", "Não foi possível enviar sua candidatura."],
    ["he", "לא הצלחנו לשלוח את המועמדות."],
  ];
  const all = { ...WESTERN, ...WORLD };
  for (const [code = "", text = ""] of waits) {
    const said = all[code];
    assert.ok(said !== undefined, code);
    const [receipt = ""] = said.arrived;
    const form = formOf(said.sendApplication);
    assert.equal(outcomeOf(form, page(receipt)), "applied", receipt);
    assert.equal(outcomeOf(form, page(`${receipt}\n${text}`)), "unclear", text);
    assert.equal(outcomeOf(form, page(`${DOUBTS[code]?.thanks}\n${text}`)), "unclear", text);
  }
});

void test("a denial in one language ends a yes in another, English and Arabic ones too", () => {
  const form = formOf("Submit application");
  for (const yes of ["Thank you for applying.", "تم استلام طلبك بنجاح.", "Bewerbung eingegangen."])
    for (const no of ["Bewerbung fehlgeschlagen.", "Votre candidature n’a pas été envoyée."])
      assert.equal(outcomeOf(form, page(`${yes}\n${no}`)), "unclear", `${yes} ${no}`);
  // Persian and Urdu share words with Arabic that say something else there.
  const arabic = "تم استلام طلبك بنجاح.\nسنرد عليك بعد تكميل المراجعة.\nهذه الوظيفة ضمن قسم آخر.";
  assert.equal(outcomeOf(form, page(arabic)), "applied");
});

void test("a button that searches sends no application, and one that leaves a page moves no form", () => {
  for (const name of ["Søk", "Hae", "Sök", "Søg"])
    assert.equal(pressSubmits(formOf(name)), false, name);
  for (const name of ["Weiter zur Startseite", "Weiter zu den Stellen"]) {
    const { sendApplication, arrived } = WESTERN["de"] ?? { sendApplication: "", arrived: [] };
    const after = page(arrived[0] ?? "", { buttons: [name] });
    assert.equal(outcomeOf(formOf(sendApplication), after), "applied", name);
  }
  for (const name of [
    "Weiter zum nächsten Schritt",
    "Weiter zu Schritt 2",
    "Weiter zur Zusammenfassung",
  ])
    assert.equal(pressSends(formOf(name)), true, name);
  // A press on Next is watched as one on Continue is, and neither sends the form.
  for (const name of ["Weiter", "Continue"]) {
    assert.equal(pressSends(formOf(name)), true, name);
    assert.equal(pressSubmits(formOf(name)), false, name);
  }
});
