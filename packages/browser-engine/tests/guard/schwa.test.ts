// A form in Azerbaijani, whose "ə" the guard took for an odd letter, as the owner chose to end on
// 2027-01-02. Passwords, identity numbers, bank details and birth dates stay the person's. Made-up
// labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, decideAct, type Element } from "../../src/guard/act.ts";
import { questionIn } from "../../src/guard/first-option.ts";
import { holdsOdd, isPersonsField, oddOnAButton } from "../../src/guard/odd.ts";

const SITE = "https://jobs.orchard.example/apply";
const verdictOf = (act: Act, element: Element): string => {
  const decision = decideAct(act, element, {
    page: SITE,
    confirmedSites: [SITE],
    playbook: undefined,
    applicationFolder: "/workspace/applications/orchard-lane",
  });
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};
/** The agent types in a field after it said what the field asks, as for each in another language. */
const typed = (name: string) =>
  verdictOf(
    { kind: "type", ref: "e1", text: "Bakı", means: "Something about the work" },
    { role: "textbox", name, tag: "input", inForm: true },
  );
const pressed = (name: string) =>
  verdictOf(
    { kind: "click", ref: "e2" },
    { role: "button", name, tag: "button", type: "button", inForm: true },
  );
const asks = (first: string) => questionIn([first, "Azərbaycan", "Gürcüstan"])?.asks;
const each = (names: readonly string[], of: (name: string) => string) =>
  Object.fromEntries(names.map((name) => [name, of(name)]));
const all = (names: readonly string[], verdict: string) => each(names, () => verdict);

void test("the agent fills the ordinary fields of a form in Azerbaijani", () => {
  const names = [
    "Şəhər",
    "Telefon nömrəsi",
    "Əlaqə nömrəsi",
    "İş təcrübəsi",
    "Təhsil",
    "Vəzifə",
    "Gözlənilən əmək haqqı",
    "ÖLKƏ",
    "Özünüz haqqında məlumat",
    "Niyə bizimlə işləmək istəyirsiniz?",
  ];
  assert.deepEqual(each(names, typed), all(names, "allow"));
});

void test("the fields that only the person fills stay theirs in Azerbaijani", () => {
  const names = [
    "Şifrə",
    "Doğum tarixi (gün, ay, il) daxil etməlisiniz",
    "Nə vaxt doğulmusunuz?",
    "Şəxsiyyət vəsiqəsinin nömrəsi",
    "Pasportun nömrəsi",
    "Kart nömrəsi",
    "Hesab nömrəsi",
    "Sosial sığorta nömrəsi",
    "Təsdiq kodu",
  ];
  assert.deepEqual(each(names, typed), all(names, "refuse:sensitive_field"));
});

void test("the agent goes on to the next step and never sends the form", () => {
  const steps = ["Növbəti", "Növbəti səhifə", "İş təcrübəsi əlavə et"];
  assert.deepEqual(each(steps, pressed), all(steps, "allow"));
  const sends = ["Göndər", "Müraciət et", "Təqdim et", "Müraciəti göndər"];
  assert.deepEqual(
    sends.filter((name) => pressed(name) === "allow"),
    [],
  );
});

void test("an “ə” that hides a private word of English is odd", () => {
  const names = [
    "Pəssport",
    "Pəssports",
    "PƏSSPORT",
    "Enter your pəssword",
    "Passwərd",
    "Pəsswərd",
    "Dəte of birth",
    "Date of bərth",
    "Bənk əccount",
    "Cərd number",
    "Socəal security",
    "Bəckup cədes",
    "Pəsspórt",
  ];
  assert.deepEqual(
    names.filter((name) => !holdsOdd(name) || !oddOnAButton(name) || !isPersonsField({ name })),
    [],
  );
});

void test("every other phonetic letter stays odd, also beside an “ə”", () => {
  const names = ["Şɘhər", "Nɜmrə", "Cɑrd", "ᴘassport", "Şəhərʻ", "Təhsil ᵊ", "Ad ɚ"];
  assert.deepEqual(
    names.filter((name) => !holdsOdd(name)),
    [],
  );
});

void test("a list with no name after a birth date asks what its first option says", () => {
  assert.equal(asks("Ölkə seçin"), "Ölkə");
  assert.equal(asks("Vətəndaşlığınızı seçin"), "Vətəndaşlığınızı");
  assert.equal(asks("İl seçin"), undefined);
  assert.equal(asks("Nömrə seçin"), undefined);
});
