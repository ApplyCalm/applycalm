// What the agent may do with a button that takes a file (ARCHITECTURE §4.4). Some pages make the
// file field only once such a button is pressed, so an upload may press it, as the owner chose on
// 2026-12-29. A click on it stays the person's.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Act,
  type ActContext,
  decideAct,
  type Element,
  pressesIt,
} from "../../src/guard/act.ts";

const BUTTON: Element = {
  role: "button",
  name: "Dateien hochladen",
  tag: "button",
  type: "button",
  inForm: true,
};
const SITE = "https://orchard-lane.example/apply";
const FOLDER = "/workspace/applications/orchard-lane";
const CONTEXT: ActContext = {
  page: SITE,
  confirmedSites: [SITE],
  playbook: undefined,
  applicationFolder: FOLDER,
};
const UPLOAD: Act = { kind: "upload", ref: "e1", path: `${FOLDER}/cv.pdf` };

const verdictOf = (act: Act, element: Element, context: ActContext = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("a button that says it takes a file and does nothing else takes an upload", () => {
  const { type: _, ...typeless } = BUTTON;
  for (const element of [
    BUTTON,
    { ...BUTTON, name: "Upload CV" },
    { ...BUTTON, name: "ارفع سيرتك" },
    { ...BUTTON, name: "上传CV" },
    { ...BUTTON, name: "CVをアップロード" },
    { ...BUTTON, name: "انتخاب فایل\u200Cها" },
    { ...BUTTON, drawnAt: ["Dateien hochladen"] },
    { ...BUTTON, tag: "input" },
    { ...typeless, tag: "DIV" },
    // With no form around it, a button with no type sends none.
    { ...typeless, inForm: false },
  ])
    assert.equal(verdictOf(UPLOAD, element), "allow", JSON.stringify(element));
});

void test("one that sends a form, is a link or says anything else takes none", () => {
  const { type: _, ...typeless } = BUTTON;
  for (const element of [
    typeless,
    { ...BUTTON, type: "submit" },
    { ...BUTTON, type: "reset" },
    { ...BUTTON, tag: "input", type: "image" },
    { ...BUTTON, tag: "input", type: "checkbox" },
    { ...BUTTON, tag: "a" },
    { ...BUTTON, tag: "label" },
    { ...BUTTON, role: "link", tag: "a" },
    { ...BUTTON, role: "menuitem", tag: "div" },
    { ...BUTTON, inList: true },
    { ...BUTTON, actsElsewhere: true },
    { ...BUTTON, name: "" },
    { ...BUTTON, name: "Submit application" },
    { ...BUTTON, name: "Upload CV and apply" },
    { ...BUTTON, name: "Upload CV and Easy Apply" },
    { ...BUTTON, name: "Upload CV and continue" },
    { ...BUTTON, name: "Lebenslauf hochladen und absenden" },
    { ...BUTTON, name: "Upload from Dropbox" },
    { ...BUTTON, name: "Next" },
    // The person reads what is drawn there.
    { ...BUTTON, name: "Upload CV", drawnAt: ["Apply now"] },
    { ...BUTTON, name: "Upload CV", drawnAt: ["Upload CV and Easy Apply"] },
    { ...BUTTON, drawnAt: ["Jetzt bewerben"] },
    // An odd letter may hide what a word says.
    { ...BUTTON, name: "Uplоad CV" },
  ])
    assert.equal(verdictOf(UPLOAD, element), "refuse:not_a_file_field", JSON.stringify(element));
});

void test("a button for the person's private data stays theirs", () => {
  const passport = { ...BUTTON, name: "Upload passport number page" };
  assert.equal(verdictOf(UPLOAD, passport), "refuse:not_a_file_field");
  assert.equal(verdictOf(UPLOAD, { ...BUTTON, persons: true }), "refuse:sensitive_field");
  const grouped = { ...BUTTON, groups: ["Passport number"] };
  assert.equal(verdictOf(UPLOAD, grouped), "refuse:sensitive_field");
});

void test("it takes a file of the application's folder, on a confirmed site with no socket", () => {
  const upload = (path: string) => verdictOf({ kind: "upload", ref: "e1", path }, BUTTON);
  assert.equal(upload("/workspace/cv.pdf"), "refuse:outside_application_folder");
  assert.equal(upload(`${FOLDER}/downloads/cv.pdf`), "refuse:in_downloads");
  assert.equal(
    verdictOf(UPLOAD, BUTTON, { ...CONTEXT, confirmedSites: [] }),
    "handoff:site_not_confirmed",
  );
  // No hold of layer 3 stops what a page says over a socket once its button is pressed.
  assert.equal(verdictOf(UPLOAD, BUTTON, { ...CONTEXT, bySocket: true }), "refuse:no_file_field");
});

void test("a click on it stays the person's, and it takes no tick, choice or words", () => {
  assert.equal(verdictOf({ kind: "click", ref: "e1" }, BUTTON), "handoff:button_needs_human");
  assert.equal(
    verdictOf({ kind: "check", ref: "e1", checked: true }, BUTTON),
    "refuse:not_a_choice",
  );
  assert.equal(
    verdictOf({ kind: "select", ref: "e1", option: "a" }, BUTTON),
    "refuse:not_a_choice",
  );
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "a" }, BUTTON), "refuse:not_a_field");
});

void test("a click, a tick on an answer and an upload on such a button press what they act on", () => {
  assert.equal(pressesIt(UPLOAD, BUTTON), true);
  assert.equal(pressesIt({ kind: "click", ref: "e1" }, BUTTON), true);
  const tick: Act = { kind: "check", ref: "e1", checked: true };
  assert.equal(pressesIt(tick, { ...BUTTON, name: "Yes", showsAnswer: true }), true);
  assert.equal(
    pressesIt(tick, { ...BUTTON, role: "checkbox", tag: "input", type: "checkbox" }),
    false,
  );
  assert.equal(pressesIt(UPLOAD, { ...BUTTON, tag: "input", type: "file" }), false);
  assert.equal(pressesIt({ kind: "type", ref: "e1", text: "a" }, BUTTON), false);
});
