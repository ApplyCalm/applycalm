// A closed part of a form is opened by a press of the button that is its heading, on a site the
// person confirmed (ARCHITECTURE §4.4). The heading is the proof, and every word on the button that
// could make the press do more keeps it the person's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ActContext, closedPart, decideAct, type Element } from "../../src/guard/act.ts";

const PAGE = "https://careers.orchard-lane.example/apply/12";
const CONTEXT: ActContext = {
  page: PAGE,
  confirmedSites: [PAGE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const PART: Element = {
  role: "button",
  name: "Profile Information",
  tag: "button",
  type: "button",
  inForm: true,
  heads: { closed: true, words: ["Profile Information"] },
  written: ["Profile Information"],
};
const PERSONS = "handoff:button_needs_human";
const STAYS = "refuse:part_stays_closed";

const verdictOf = (element: Element, context: ActContext = CONTEXT) => {
  const decision = decideAct({ kind: "click", ref: "e1" }, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};
const saying = (...words: readonly string[]) => ({ heads: { closed: true, words } });
/** What a press of a part's button answers whose name says `words`, or that shows them besides. */
const named = (name: string) => verdictOf({ ...PART, name, ...saying(name) });
const showing = (words: string) => verdictOf({ ...PART, ...saying(PART.name, words) });

void test("the button that is the heading of a closed part is pressed, however the page builds it", () => {
  const { type: _type, written: _written, ...bare } = PART;
  for (const element of [
    PART,
    { ...PART, inForm: false },
    { ...PART, tag: "BUTTON", type: "Button" },
    { ...PART, tag: "input" },
    { ...bare, tag: "div" },
    { ...bare, tag: "span", inForm: false },
    // A group around it says what the form is for, and nothing of this button.
    { ...PART, groups: ["Apply for Baker"], written: ["Profile Information", "Apply for Baker"] },
    { ...PART, groups: ["Bewerbung", "Anmelden"] },
  ])
    assert.equal(verdictOf(element), "allow", JSON.stringify(element));
});

void test("the headings of a form's parts are opened, in any language, also one named by a file", () => {
  for (const name of [
    "My Documents",
    "Resume / CV",
    "Employment History",
    "Formal Education",
    "Job-Specific Information",
    "More details",
    "Contact form",
    "البيانات الشخصية",
    "الملف الشخصي",
    "المستندات",
    "الخبرات العملية",
    "Persönliche Angaben",
    "Berufserfahrung",
    "Expérience professionnelle",
    "Datos personales",
    "学歴",
  ])
    assert.equal(named(name), "allow", name);
});

void test("a heading that holds such a word as a thing is opened", () => {
  for (const name of [
    "ملفي الشخصي",
    "اللغة المفضلة",
    "معلومات الحساب",
    "طريقة الدفع",
    "شروط القبول",
    "Kontaktformular",
    "Formulaire de contact",
    "Informations du compte",
    "Datos de la cuenta",
    "Experiencia con clientes",
    "Arbeit mit Kindern",
    "Email preferences",
    "Referred by",
    "Account information",
    "LinkedIn profile",
    "Work with children",
    "Professional registration",
    "Privacy and consent",
    "Your consent",
    "سياسة الإلغاء",
  ])
    assert.equal(named(name), "allow", name);
});

void test("a button that is no such heading is the person's, as Expand all is", () => {
  const { heads: _, ...unmarked } = PART;
  assert.equal(verdictOf(unmarked), PERSONS);
  assert.equal(verdictOf({ ...unmarked, name: "Expand all sections" }), PERSONS);
});

void test("one that can send a form, a link, a label and a summary are the person's", () => {
  const { type: _, ...untyped } = PART;
  for (const element of [
    { ...PART, type: "submit" },
    untyped,
    { ...untyped, inForm: false },
    { ...PART, type: "reset" },
    { ...PART, type: "menu" },
    { ...PART, tag: "input", type: "submit" },
    { ...PART, tag: "input", type: "image" },
    { ...PART, tag: "input", type: "file" },
    { ...PART, tag: "input", type: "checkbox" },
    { ...untyped, tag: "a" },
    { ...untyped, tag: "a", role: "link" },
    { ...untyped, tag: "area" },
    { ...untyped, tag: "label" },
    { ...untyped, tag: "summary" },
    { ...untyped, tag: "SUMMARY" },
    { ...untyped, tag: "iframe" },
    { ...PART, role: "menuitem" },
    { ...PART, role: "tab" },
    { ...PART, role: "generic" },
  ])
    assert.equal(verdictOf(element), PERSONS, JSON.stringify(element));
});

void test("a name that sends, goes on, signs in, pays or deletes keeps the press the person's", () => {
  for (const name of [
    "Submit application",
    "Apply",
    "Apply with your profile",
    "Review and submit",
    "Send",
    "Finish",
    "Save",
    "Sign in",
    "Log in to your account",
    "Pay now",
    "Payment",
    "Agree to the terms",
    "Delete profile",
    "Remove this job",
    "Cancel my profile",
    "Clear the form",
    "إرسال الطلب",
    "تقديم",
    "تسجيل الدخول",
    "الدفع",
    "حذف الملف",
    "إلغاء",
    "Bewerbung absenden",
    "Anmelden",
    "Jetzt bewerben",
    "Envoyer ma candidature",
    "Se connecter",
    "Iniciar sesión",
    "提交",
    "登录",
    "Отправить",
    "지금 Submit",
  ])
    assert.equal(named(name), PERSONS, name);
});

void test("so do the forms a button uses, to a woman too, in its name and on it", () => {
  for (const name of [
    "أرسلي الطلب",
    "قدمي الآن",
    "وافقي على الشروط",
    "احفظي المسودة",
    "احذفي الطلب",
    "سحب الطلب",
    "إنشاء حساب",
    "إعادة تعيين النموذج",
    "ابدئي من جديد",
    "Reset form",
    "Start over",
    "Discard draft",
    "Withdraw application",
    "Save draft",
    "Save and exit",
    "Entwurf speichern",
    "Create account",
    "Konto erstellen",
    "Créer un compte",
    "アカウント作成",
    "Continue with Google",
    "تابع مع جوجل",
    "Consent to marketing emails",
    "I consent to the terms",
    "Give consent",
    "Grant your consent",
    "Complete registration",
    "Complete your profile",
    "Resubmit",
    "Logout",
    "Log out",
    "Connect your calendar",
    // These two begin with the letters of the article.
    "نعم، إلغاء الطلب",
    "نعم، ألغي الطلب",
    // After a word that asks, the article names what to do.
    "الرجاء الحذف",
    "الرجاء الموافقة",
    "يرجى الدفع",
    "من فضلك الحذف",
    "زر الدخول",
    "منح الموافقة",
  ]) {
    assert.equal(named(name), PERSONS, name);
    assert.equal(showing(name), PERSONS, name);
  }
});

void test("such a word is read through joiners and mixed letters, on the button as in its name", () => {
  for (const words of ["지금Submit", "ارس\u200Cال الطلب", "حذ\u200Cف"])
    for (const verdict of [named(words), showing(words)]) assert.equal(verdict, PERSONS, words);
  // A Cyrillic letter that looks as the Latin one does.
  for (const words of ["Dеlete", "Sаve draft"])
    for (const verdict of [named(words), showing(words)]) assert.equal(verdict, STAYS, words);
});

void test("a button that asks for a file takes an upload and no click, also when it says it is closed", () => {
  for (const name of [
    "Upload CV",
    "Attach a file",
    "Choose files",
    "ارفع سيرتك الذاتية",
    "Lebenslauf hochladen",
    "Upload CV from Dropbox",
    `Upload CV ${"and read all that this page says of it ".repeat(5)}`,
    "Dokumente auswählen und danach prüfen",
  ])
    assert.equal(named(name), PERSONS, name);
});

void test("all the page writes on the button counts as its name does", () => {
  for (const element of [
    { ...PART, ...saying("Profile Information", "Submit application") },
    { ...PART, ...saying("Profile Information إرسال") },
  ])
    assert.equal(verdictOf(element), PERSONS, JSON.stringify(element));
});

void test("a part of the person's own data, or whose button holds another control, stays closed", () => {
  for (const element of [
    { ...PART, name: "Bank details" },
    // What only the person gives counts wherever the button says it.
    { ...PART, name: "Your details", ...saying("Your details", "Bank details") },
    { ...PART, name: "Pro\u200Bfile" },
    { ...PART, persons: true },
    { ...PART, actsElsewhere: true },
    // A read leaves out a name past 900 characters, and that of a button with a link in it.
    { ...PART, name: "" },
    { ...PART, name: "", actsElsewhere: true },
    { ...PART, written: "unread" as const },
  ])
    assert.equal(verdictOf(element), STAYS, JSON.stringify(element));
  assert.equal(verdictOf({ ...PART, inList: true }), "refuse:drawn_list");
  assert.equal(verdictOf({ ...PART, showsAnswer: true }), "refuse:answer_button");
});

/** A heading's button named `name` that does not say that its part is closed. */
const unsaid = (name: string) => ({ ...PART, name, heads: { closed: false, words: [name] } });

void test("a heading's button that does not say its part is closed is not pressed, and the tab stays", () => {
  for (const element of [
    unsaid("Edit"),
    unsaid("Profile Information"),
    unsaid("Bank details"),
    { ...unsaid(""), tag: "div", type: "button" },
  ])
    assert.equal(verdictOf(element), STAYS, JSON.stringify(element));
  // One that sends, follows a link or says that it does more is the person's as before.
  const { type: _, ...untyped } = unsaid("Edit");
  for (const element of [
    { ...unsaid("Edit"), type: "submit" },
    untyped,
    { ...untyped, tag: "a" },
    { ...untyped, tag: "summary" },
    { ...unsaid("Edit"), role: "link" },
    unsaid("Delete"),
    unsaid("Submit application"),
    { ...unsaid("Edit"), heads: { closed: false, words: ["Edit", "Save draft"] } },
  ])
    assert.equal(verdictOf(element), PERSONS, JSON.stringify(element));
  assert.equal(verdictOf(unsaid("Next")), "allow");
});

void test("a step in a heading is pressed as a step, and no part is asked about", () => {
  assert.equal(closedPart(PART), true);
  const adds = { ...PART, name: "Add another", ...saying("Add another") };
  assert.equal(verdictOf(adds), "allow");
  assert.equal(closedPart(adds), false);
  assert.equal(closedPart({ ...PART, heads: { closed: false, words: [PART.name] } }), false);
});

void test("no closed part is opened off the site, or where the page talks to its site by socket", () => {
  assert.equal(verdictOf(PART, { ...CONTEXT, confirmedSites: [] }), "handoff:site_not_confirmed");
  assert.equal(
    verdictOf(PART, { ...CONTEXT, page: "https://other.example/apply" }),
    "handoff:site_not_confirmed",
  );
  assert.equal(verdictOf(PART, { ...CONTEXT, bySocket: true }), PERSONS);
});
