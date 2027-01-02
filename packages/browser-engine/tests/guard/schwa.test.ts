// A form in Azerbaijani, whose "ə" the guard took for an odd letter, as the owner chose to end on
// 2027-01-02. Passwords, identity numbers, bank details and birth dates stay the person's. Made-up
// labels only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, decideAct, type Element } from "../../src/guard/act.ts";
import { questionIn } from "../../src/guard/first-option.ts";
import { holdsOdd } from "../../src/guard/odd.ts";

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
/** A button among others that shows by its mark whether it is the answer, as Yes and No do. */
const answered = (name: string) =>
  verdictOf(
    { kind: "check", ref: "e3", checked: true, means: "Whether the person can" },
    { role: "button", name, tag: "button", type: "button", inForm: true, showsAnswer: true },
  );
const pressed = (name: string) =>
  verdictOf(
    { kind: "click", ref: "e2" },
    { role: "button", name, tag: "button", type: "button", inForm: true },
  );
/** The button of a heading that opens a closed part of the form. */
const opens = (name: string) => {
  const button = { role: "button", name, tag: "button", type: "button", inForm: true };
  return verdictOf(
    { kind: "click", ref: "e2" },
    { ...button, heads: { closed: true, words: [name] } },
  );
};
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

void test("the agent gives an answer with a button and sends nothing with one", () => {
  const answers = ["Bəli", "Xeyr", "Hə", "Ən azı 5 il", "Bəy", "İngilis dili – əla"];
  assert.deepEqual(each(answers, answered), all(answers, "allow"));
  const sends = [
    "Müraciət",
    "İndi müraciət",
    "Göndərmək",
    "Dəne",
    "DƏNƏ",
    "Səbmit",
    "Pəy",
    "Enviər",
    "Absəndən",
    "Envoyər",
    "Invəare",
  ];
  assert.deepEqual(
    sends.filter((name) => answered(name) === "allow"),
    [],
  );
});

void test("the agent opens no closed part whose heading hides what else a press does", () => {
  const parts = ["İş təcrübəsi", "Təhsil", "Əlavə məlumat", "Şəxsi məlumatlar"];
  assert.deepEqual(each(parts, opens), all(parts, "allow"));
  const names = ["Upləad", "Əttach", "Brəwse", "Stərt over", "Start əver", "Clər", "Səve"];
  assert.deepEqual(
    names.filter((name) => opens(name) === "allow"),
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
    "Pəsswörd",
    "Pəsspört number",
    "Birthdaə",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("an “ə” hides such a word in one that is glued to others too", () => {
  const names = [
    "PəssportNumber",
    "pəssportnumber",
    "dəteofbirth",
    "BənkAccount",
    "birthdəte",
    "userpəssword",
    "Retypepəssword",
  ];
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
    "Bank pən",
    "Bank BəC",
    "ITəN",
    "DəB (e.g. 01/01/2000)",
    "Dəb (e.g. 01/01/2000)",
    "DəB / PƏN",
    "SəN",
    "TəN",
    "Enter a PƏN",
    "Enter your sən",
    "Bank Sərt code",
    "Email ƏTP",
    "Aadhər number",
    "Gəvt ID",
    "Əcc no.",
    "Kuwəit ID",
    "ITƏN",
    "TƏN",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("the longer words of the guard's English rules are odd with an “ə” in them", () => {
  const names = [
    "pəsscode pəssphrase əccount rəuting trənsit brənch",
    "insurənce secərity socəal natəonal pərsonal governmənt Emirətes əqama",
    "licənce pərmit residənce trəvel docəment identəfication verificətion",
    "numbər birthdəy crədit debət holdər əxpiry səvings depəsit",
  ].flatMap((line) => line.split(" "));
  assert.deepEqual(notOdd(names), []);
});

void test("the agent presses no step whose name hides what else it does", () => {
  const names = [
    "Continue and səbmit",
    "Next and sənd",
    "Continue to pəy",
    "Save and contənue əs guest",
    "Continue and əgree",
    "Continue wəth Google",
    "Continue and enviər",
    "Next and bewərben",
    "Continue tə pəy",
    "Next ənd dənə",
    "Save and continue əs a guest",
    "Continue and bəy a pass",
    "Continue vəa Okta",
    "Continue und əbsenden",
    "Next / Skəcka",
    "Continue and pəy 50 AZN",
    "Continue əs Mr",
    "Next and əbsenden",
    "Continue and bəşvur",
    "Continue and quicksəbmit",
    "Add tə favourites",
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
    "Əlavə bilgilər",
    "Kreditə nəzarət təcrübəniz",
    "Fayl (CV-yə), CV-nə və ya IT-yə",
    "CV və Cover Letter",
    "Sərt (Hard) bacarıqlar",
    "Ən normal saat",
    "Ən ideal variant",
    "Mədəni fəaliyyət",
    "Əməl və güvənlik",
    "Ən top 3 bacarığınız",
    "Nə model",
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
    "Cərte bancaire",
    "Cləve",
    "Doğəm tarihi",
  ];
  assert.deepEqual(notOdd(names), []);
});

void test("a list of countries in Azerbaijani holds no odd one", () => {
  // As Unicode's own list names them (CLDR).
  const countries = [
    "Birləşmiş Ərəb Əmirlikləri | Əfqanıstan | Antiqua və Barbuda | Ermənistan | Azərbaycan",
    "Bosniya və Herseqovina | Bəhreyn | Mərkəzi Afrika Respublikası | İsveçrə | Əlcəzair",
    "Seuta və Melilya | Qərbi Saxara | Birləşmiş Krallıq | Cəbəllütariq",
    "Cənubi Corciya və Cənubi Sendviç adaları | Herd və Makdonald adaları",
    "Britaniyanın Hind Okeanı Ərazisi | Sent-Kits və Nevis | Cənubi Koreya | Mərakeş",
    "Müqəddəs Pyer və Mikelon | Fələstin Əraziləri | Qətər | Səudiyyə Ərəbistanı",
    "Müqəddəs Yelena | Svalbard və Yan-Mayen | Cənubi Sudan | San-Tome və Prinsipi",
    "Törks və Kaykos adaları | Fransanın Cənub Əraziləri | Şərqi Timor | Türkmənistan",
    "Türkiyə | Trinidad və Tobaqo | Birləşmiş Millətlər Təşkilatı",
    "Amerika Birləşmiş Ştatları | Özbəkistan | Sent-Vinsent və Qrenadinlər | Uollis və Futuna",
    "Yəmən | Cənub Afrika",
  ].flatMap((line) => line.split(" | "));
  const tongues = ["ərəb", "azərbaycan", "erməni", "özbək", "ləzgi", "pəhləvi", "çərkəz"];
  assert.deepEqual([...countries, ...tongues].filter(holdsOdd), []);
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

void test("a long text with an “ə” is read as fast as it is long, and never fails", () => {
  // Electron's Node refuses a pattern as long as one of these words.
  assert.equal(holdsOdd("əa".repeat(900)), false);
  assert.equal(holdsOdd(`p${"əa".repeat(900)}ss`), false);
  assert.equal(holdsOdd(`${"ə".repeat(50_000)} ${"pəSs".repeat(10_000)}`), false);
});
