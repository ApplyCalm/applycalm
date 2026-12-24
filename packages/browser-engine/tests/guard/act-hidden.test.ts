// What the agent may do with a radio button, a box or a file field its page hides and draws on a
// label, a button or a link (ARCHITECTURE §4.4). The guard judges the hidden control itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Act,
  type ActContext,
  decideAct,
  type Element,
  onlyTheirs,
} from "../../src/guard/act.ts";

const RADIO: Element = {
  role: "radio",
  name: "Male",
  tag: "input",
  type: "radio",
  inForm: true,
  hidden: true,
};
const BOX: Element = { ...RADIO, role: "checkbox", name: "I agree", type: "checkbox" };
const FILE: Element = { ...RADIO, role: "button", name: "Resume* Choose file", type: "file" };
const SITE = "https://orchard-lane.example/apply";
const CONTEXT: ActContext = {
  page: SITE,
  confirmedSites: [SITE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const CHECK: Act = { kind: "check", ref: "h1", checked: true };
const UPLOAD: Act = {
  kind: "upload",
  ref: "h1",
  path: "/workspace/applications/orchard-lane/cv.pdf",
};

const verdictOf = (act: Act, element: Element, context: ActContext = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("a hidden choice is ticked and a hidden file field takes a file, on a confirmed site", () => {
  assert.equal(verdictOf(CHECK, RADIO), "allow");
  assert.equal(verdictOf(CHECK, BOX), "allow");
  assert.equal(verdictOf(UPLOAD, FILE), "allow");
  const away = { ...CONTEXT, confirmedSites: [] };
  for (const [act, element] of [
    [CHECK, RADIO],
    [UPLOAD, FILE],
  ] as const)
    assert.equal(verdictOf(act, element, away), "handoff:site_not_confirmed");
});

void test("a hidden control takes no key, no click and no words", () => {
  for (const element of [RADIO, BOX, FILE]) {
    assert.equal(
      verdictOf({ kind: "press", ref: "h1", key: "Tab" }, element),
      "refuse:not_focusable",
    );
    assert.equal(verdictOf({ kind: "click", ref: "h1" }, element), "handoff:button_needs_human");
    assert.equal(
      verdictOf({ kind: "type", ref: "h1", text: "Rana" }, element),
      "refuse:not_a_field",
    );
  }
});

void test("a hidden box whose label says it sends is no choice", () => {
  for (const name of ["Submit application", "Next", "Save and continue", "إرسال الطلب"])
    assert.equal(verdictOf(CHECK, { ...BOX, name }), "refuse:not_a_choice", name);
  for (const name of ["Send me news", "I agree to apply for this job"])
    assert.equal(verdictOf(CHECK, { ...BOX, name }), "allow", name);
});

void test("a hidden file field whose button also sends takes no file", () => {
  for (const drawn of [
    "Upload CV and apply",
    "Attach & submit",
    "Submit application",
    "إرفاق السيرة وتقديم الطلب",
    "ارفع سيرتك ثم أرسل الطلب",
    "Easy apply with your CV",
    "Click to apply",
  ]) {
    const element = { ...FILE, name: `Resume* ${drawn}`, drawn: ["Choose file", drawn] };
    assert.equal(verdictOf(UPLOAD, element), "refuse:not_a_file_field", drawn);
    // One the page shows has a line of its own, which says that it takes a file.
    assert.equal(verdictOf(UPLOAD, { ...element, hidden: false }), "allow", drawn);
  }
  for (const drawn of [
    "Upload your CV to apply",
    "ارفع سيرتك الذاتية للتقديم",
    "To apply, upload your CV",
  ])
    assert.equal(verdictOf(UPLOAD, { ...FILE, name: drawn, drawn: [drawn] }), "allow", drawn);
  // The words before the button are the page's, as a heading's are, and tell nothing of it.
  const headed = { ...FILE, name: "Apply for Driver Upload CV", drawn: ["Upload CV"] };
  assert.equal(verdictOf(UPLOAD, headed), "allow");
});

void test("a box the page shows and draws over is no choice when the drawing says it sends", () => {
  const shown = { ...BOX, hidden: false };
  for (const drawn of ["Submit application", "Next", "إرسال الطلب"]) {
    // The page may name the box by other words than those it draws.
    for (const name of [drawn, "News"])
      for (const words of [[drawn], ["News", drawn]]) {
        const over = { ...shown, name, drawn: words };
        assert.equal(verdictOf(CHECK, over), "refuse:not_a_choice", drawn);
        // One the page hides may have two labels too, which the read shows as one name.
        const hidden = { ...over, name: words.join(" "), hidden: true };
        assert.equal(verdictOf(CHECK, hidden), "refuse:not_a_choice", drawn);
      }
    assert.equal(verdictOf(CHECK, { ...shown, name: drawn }), "allow", drawn);
  }
  for (const drawn of ["Send me news", "أوافق على الشروط"])
    assert.equal(verdictOf(CHECK, { ...shown, name: drawn, drawn: [drawn] }), "allow", drawn);
});

void test("a hidden control for the person's private data is theirs, a file field too", () => {
  for (const name of ["Passport number page Choose file", "صفحة رقم جواز السفر اختر الملف"]) {
    assert.equal(verdictOf(UPLOAD, { ...FILE, name }), "refuse:sensitive_field", name);
    // The words of a hidden label, which the read does not show, count as well.
    assert.equal(verdictOf(UPLOAD, { ...FILE, written: [name] }), "refuse:sensitive_field", name);
  }
  assert.equal(verdictOf(CHECK, { ...RADIO, persons: true }), "refuse:sensitive_field");
  assert.equal(verdictOf(UPLOAD, { ...FILE, persons: true }), "refuse:sensitive_field");
});

void test("a read tells a hidden choice of the person's as the guard does", () => {
  const born = { ...RADIO, name: "January", written: ["Date of birth: January"] };
  assert.equal(onlyTheirs(born), true);
  assert.equal(verdictOf(CHECK, born), "refuse:sensitive_field");
  assert.equal(onlyTheirs({ ...RADIO, name: "January", written: ["Start date: January"] }), false);
  assert.equal(onlyTheirs({ ...born, written: ["January", "Date of birth: January"] }), true);
  assert.equal(onlyTheirs({ ...BOX, name: "Number", groups: ["Passport"] }), true);
});

void test("a hidden choice whose words hold a byte order mark is the person's, by its group too", () => {
  // The mark hides the word from a plain match, so the words "Bank" and "Savings" are not read here.
  const mark = String.fromCodePoint(0xfeff);
  const theirs = [
    { ...RADIO, name: "Chase", groups: [`Ba${mark}nk`] },
    { ...BOX, name: `Sav${mark}ings` },
    { ...BOX, name: "Savings", written: [`Sav${mark}ings`] },
  ];
  for (const element of theirs) {
    assert.equal(onlyTheirs(element), true, element.name);
    assert.equal(verdictOf(CHECK, element), "refuse:sensitive_field", element.name);
  }
});

void test("a hidden choice in a list the page draws, or one that acts elsewhere, stays refused", () => {
  assert.equal(verdictOf(CHECK, { ...BOX, inList: true }), "refuse:drawn_list");
  assert.equal(verdictOf(CHECK, { ...BOX, actsElsewhere: true }), "refuse:acts_elsewhere");
});

void test("only a file field takes a file, and only one of the application's folder", () => {
  assert.equal(verdictOf(UPLOAD, RADIO), "refuse:not_a_file_field");
  assert.equal(verdictOf(CHECK, FILE), "refuse:not_a_choice");
  assert.equal(
    verdictOf({ ...UPLOAD, path: "/workspace/applications/other/cv.pdf" }, FILE),
    "refuse:outside_application_folder",
  );
});

void test("a file field the page shows takes no file when what is drawn there sends", () => {
  const shown: Element = { ...FILE, hidden: false, name: "Submit your CV" };
  assert.equal(verdictOf(UPLOAD, shown), "allow");
  assert.equal(verdictOf(UPLOAD, { ...shown, drawnAt: ["Choose a file"] }), "allow");
  for (const words of ["Submit application", "Upload CV and apply", "إرسال الطلب"])
    assert.equal(
      verdictOf(UPLOAD, { ...shown, drawnAt: ["Choose a file", words] }),
      "refuse:not_a_file_field",
    );
});

void test("a school named by a word another language sends with is ticked once its meaning is told", () => {
  const school = { ...RADIO, name: "Lamar University", drawn: ["Lamar University"] };
  assert.equal(verdictOf({ ...CHECK, means: "The school" }, school), "allow");
  const send = { ...RADIO, name: "Lamar sekarang", drawn: ["Lamar sekarang"] };
  assert.equal(verdictOf({ ...CHECK, means: "The school" }, send), "refuse:not_a_choice");
});

void test("a short answer that another language sends with is ticked, hidden, drawn over or on a button", () => {
  for (const name of ["No", "Yes", "Do", "IN", "OR", "ME", "N/A"]) {
    for (const element of [RADIO, BOX]) {
      const styled = { ...element, name, drawn: [name] };
      assert.equal(verdictOf(CHECK, styled), "allow", name);
      assert.equal(verdictOf(CHECK, { ...styled, hidden: false }), "allow", name);
    }
    const answer: Element = {
      role: "button",
      name,
      tag: "button",
      type: "button",
      inForm: true,
      showsAnswer: true,
      groups: ["How are you with early starts?"],
    };
    assert.equal(verdictOf(CHECK, answer), "allow", name);
  }
  for (const name of [
    "Fine e invia",
    "Salva e invia",
    "Weiter und absenden",
    "Continuar y aplicar",
    "Submit",
    "Absenden",
    "Invia",
    "Fine",
    "Fine Arts",
  ])
    assert.equal(verdictOf(CHECK, { ...RADIO, name, drawn: [name] }), "refuse:not_a_choice", name);
});

void test("a choice that holds a bank number in its name takes no tick", () => {
  for (const element of [RADIO, BOX]) {
    const name = "Pay to DE89 3704 0044 0532 0130 00";
    assert.equal(verdictOf(CHECK, { ...element, name }), "refuse:bank_number");
    assert.equal(
      verdictOf({ ...CHECK, checked: false }, { ...element, name }),
      "refuse:needs_meaning",
    );
  }
});
