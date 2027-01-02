// A form in Azerbaijani, whose "ə" the guard took for an odd letter, as the owner chose to end on
// 2027-01-02. Passwords, identity numbers, bank details and birth dates stay the person's. Made-up
// labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, decideAct, type Element } from "../../src/guard/act.ts";
import { questionIn } from "../../src/guard/first-option.ts";
import { holdsOdd } from "../../src/guard/odd.ts";
import { CARD_NAME, ENGLISH, SHORT_OR_BESIDE } from "../../src/guard/sensitive-english.ts";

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
    "Təvəllüdünüz",
    "Anadan olduğunuz tarix",
    "Şəxsiyyət vəsiqəsinin nömrəsi",
    "Vəsiqə nömrəsi",
    "Fərdi identifikasiya nömrəsi",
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

const notOdd = (names: readonly string[]) => names.filter((name) => !holdsOdd(name));

void test("an “ə” that hides a word of the guard's own English is odd", () => {
  const names = [
    "Pəssport",
    "Pəssports",
    "PƏSSPORT",
    "Pəsspórt",
    "Pəəssword",
    "Enter your pəssword",
    "Pəsswərd",
    "Dəte of birth",
    "Bənk əccount",
    "Cərd number",
    "Socəal security",
    "Bəckup code",
    "Verifəcation code",
    "Ədentəty number",
    "Drəving ləcence",
    "Nətional ID",
    "Aadhəar",
    "Identitə card",
    "Identəties",
    "Birthdaə",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("an “ə” hides such a word in one that is glued to others too", () => {
  const names = ["PəssportNumber", "pəssportnumber", "dəteofbirth", "BənkAccount", "birthdəte"];
  assert.deepEqual(notOdd(names), []);
});

void test("an “ə” hides a short English word where English stands around it or nothing does", () => {
  const names = [
    "DəB",
    "PƏN",
    "Date əf birth",
    "əd number",
    "Sərt code",
    "Passport nə",
    "SƏN no",
    "Vəsa number",
    "ATM pən",
    "Ətp",
    "Pəy",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("every word of six letters in the guard's English rules is odd with an “ə” in it", () => {
  const words = [...ENGLISH, CARD_NAME, ...SHORT_OR_BESIDE.map(({ word }) => word)].flatMap(
    ({ source }) => source.replaceAll(/\\./g, " ").match(/[a-z]{6,}/g) ?? [],
  );
  const hidden = words.map((word) => word.replace(/[aeiou]/, "ə")).filter((word) => /ə/.test(word));
  assert.ok(hidden.length > 100);
  assert.deepEqual(notOdd(hidden), []);
});

void test("the agent presses no step whose name hides what else it does", () => {
  const names = [
    "Continue and səbmit",
    "Next and sənd",
    "Continue to pəy",
    "Save and contənue əs guest",
    "Continue and əgree",
    "Continue wəth Google",
  ];
  assert.deepEqual(
    names.filter((name) => pressed(name) === "allow"),
    [],
  );
});

void test("what an Azerbaijani form writes holds nothing odd", () => {
  const texts = [
    "Ən son iş yeriniz",
    "Ən yüksək təhsil səviyyəniz",
    "Sərt və yumşaq bacarıqlar",
    "Nə vaxt işə başlaya bilərsiniz?",
    "Bu vakansiya haqqında haradan məlumat əldə etmisiniz?",
    "Niyə məhz siz bu vəzifəyə uyğunsunuz? Nümunə ilə izah edin.",
    "Gözlənilən aylıq əmək haqqı (AZN, net)",
    "Hazırda işləyirsinizmi? Bəli / Xeyr",
    "Bəy (Mr) / Xanım (Ms)",
    "Sizə necə müraciət edək?",
    "Əlilliyiniz varmı?",
    "Hərbi mükəlləfiyyət",
    "İxtisas və ya fənn",
    "Xarici dil bilikləri: ingilis, rus, türk, ərəb",
    "Mən şərtlərlə və məxfilik siyasəti ilə razıyam",
    "Layihələrinizdən birini təsvir edin və nəticəni qeyd edin",
    "Yaşadığınız rayon, qəsəbə və ya kənd",
    "Email ünvanınız və əlaqə nömrəniz",
    "Sənətin və ya ixtisasın adı",
    "Vəsaitin mənbəyi",
    "Əmanətə qəbul",
    "Siz uşağın vəlisisiniz, yoxsa vəlidən icazəniz var?",
    "İşlə bağlı səyahətə hazırsınızmı?",
    "CV əlavə edilib, dəyişmək üçün basın",
    "Ezamiyyətə getmək və ya başqa şəhərə köçmək imkanınız",
  ];
  assert.deepEqual(texts.filter(holdsOdd), []);
});

void test("an “ə” that hides a private word of another language is odd too", () => {
  const names = [
    "Pəsswort",
    "Geburtsdətum",
    "Contrəseña",
    "Fecha de nəcimiento",
    "Dəte de naissənce",
    "Wəchtwoord",
    "Kəntonummer",
    "Reisepəss",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("every other phonetic letter stays odd, also beside an “ə”", () => {
  const names = [
    "Pǝssword",
    "Ǝmail",
    "Şɘhər",
    "Nɜmrə",
    "Cɑrd",
    "ᴘassport",
    "Şəhərʻ",
    "Təhsil ᵊ",
    "Ad ɚ",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("a list with no name after a birth date asks what its first option says", () => {
  assert.equal(asks("Ölkə seçin"), "Ölkə");
  assert.equal(asks("Vətəndaşlığınızı seçin"), "Vətəndaşlığınızı");
  assert.equal(asks("İl seçin"), undefined);
  assert.equal(asks("Nömrə seçin"), undefined);
});
