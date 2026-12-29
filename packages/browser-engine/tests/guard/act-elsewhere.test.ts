import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, type ActContext, decideAct, type Element } from "../../src/guard/act.ts";

// Made-up sites and data only (AGENTS.md, rule 8).
const CONTEXT: ActContext = {
  page: "https://boards.greenhouse.example/orchard-lane/jobs/12",
  confirmedSites: ["https://boards.greenhouse.example/orchard-lane/jobs/12"],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};

const verdictOf = (act: Act, element: Element) => {
  const decision = decideAct(act, element, CONTEXT);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

// Playwright's fill or tick on an element that is no control itself goes to the control of a label
// around it, or to a box, a radio or a button around it, which the guard never read (Next 179).
void test("typing or ticking on an element whose act Playwright passes to another is refused", () => {
  const span: Element = {
    role: "textbox",
    name: "Display name",
    tag: "SPAN",
    inForm: true,
    actsElsewhere: true,
  };
  const toggle: Element = {
    role: "switch",
    name: "Share my details",
    tag: "SPAN",
    inForm: true,
    actsElsewhere: true,
  };
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "Rana" }, span), "refuse:acts_elsewhere");
  assert.equal(
    verdictOf({ kind: "check", ref: "e2", checked: true }, toggle),
    "refuse:acts_elsewhere",
  );
  // The same elements, when the act stays on them, are allowed as before.
  const typed = { ...span, actsElsewhere: false };
  const ticked = { ...toggle, actsElsewhere: false };
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "Rana" }, typed), "allow");
  assert.equal(verdictOf({ kind: "check", ref: "e2", checked: true }, ticked), "allow");
});

// The act's own refusals and the person's fields come first, so the agent hears why it may not act
// on the field at all, and leaves it to the person (council of label-control).
void test("a field of the person's, a list's box and a line break keep their own refusal when the act goes elsewhere", () => {
  const passport: Element = {
    role: "textbox",
    name: "Passport number",
    tag: "SPAN",
    inForm: true,
    actsElsewhere: true,
  };
  const listed: Element = {
    role: "checkbox",
    name: "English",
    tag: "SPAN",
    inForm: true,
    inList: true,
    actsElsewhere: true,
  };
  const button: Element = { role: "button", name: "Next", tag: "BUTTON", inForm: true };
  assert.equal(
    verdictOf({ kind: "type", ref: "e1", text: "Rana" }, passport),
    "refuse:sensitive_field",
  );
  assert.equal(verdictOf({ kind: "check", ref: "e2", checked: true }, listed), "refuse:drawn_list");
  assert.equal(
    verdictOf({ kind: "type", ref: "e3", text: "x" }, { ...button, actsElsewhere: true }),
    "refuse:not_a_field",
  );
  const span: Element = { ...passport, name: "Display name" };
  assert.equal(
    verdictOf({ kind: "type", ref: "e1", text: "Rana\nX" }, span),
    "refuse:line_break_in_field",
  );
});

// Playwright's upload passes from an unknown element made with the tag "INPUT" in capitals to the
// file field of the label around it, which the guard never read.
void test("an upload Playwright passes to another element is refused", () => {
  const drawn: Element = {
    role: "img",
    name: "Portfolio file",
    tag: "INPUT",
    type: "file",
    inForm: false,
    actsElsewhere: true,
  };
  const upload: Act = { kind: "upload", ref: "e4", path: `${CONTEXT.applicationFolder}/cv.pdf` };
  assert.equal(verdictOf(upload, drawn), "refuse:acts_elsewhere");
  assert.equal(verdictOf(upload, { ...drawn, actsElsewhere: false }), "allow");
});

// A file from the folder's downloads or from outside it, and a choice in a list the page draws, are
// refused for what they are, so the agent hears what to do next (council of label-control).
void test("an upload's own refusals and a choice in a list the page draws come before the act going elsewhere", () => {
  const drawn: Element = {
    role: "img",
    name: "Portfolio file",
    tag: "INPUT",
    type: "file",
    inForm: false,
    actsElsewhere: true,
  };
  const path = `${CONTEXT.applicationFolder}/downloads/offer.pdf`;
  assert.equal(verdictOf({ kind: "upload", ref: "e4", path }, drawn), "refuse:in_downloads");
  assert.equal(
    verdictOf({ kind: "upload", ref: "e4", path: "/workspace/elsewhere/cv.pdf" }, drawn),
    "refuse:outside_application_folder",
  );
  const office: Element = { role: "combobox", name: "Office", tag: "DIV", inForm: true };
  const choice: Act = { kind: "select", ref: "e5", option: "East" };
  assert.equal(verdictOf(choice, { ...office, actsElsewhere: true }), "refuse:drawn_list");
  const toggle: Element = { role: "switch", name: "Share my details", tag: "SPAN", inForm: true };
  assert.equal(verdictOf(choice, { ...toggle, actsElsewhere: true }), "refuse:drawn_list");
});

// A page that draws a list anew leaves the native one in the label with it. Only a choice there puts
// nothing into the native one, so a fill, a tick or a click is refused as before.
void test("a choice in a drawn list on the label of a native one is allowed, and no other act there", () => {
  const drawn: Element = {
    role: "combobox",
    name: "Course",
    tag: "SPAN",
    inForm: true,
    actsElsewhere: true,
    over: { role: "combobox", name: "Course", tag: "SELECT", inForm: true },
  };
  const choice: Act = { kind: "select", ref: "e6", option: "Grafting" };
  assert.equal(verdictOf(choice, drawn), "allow");
  const { over, ...alone } = drawn;
  assert.equal(verdictOf(choice, alone), "refuse:drawn_list");
  // The page copies the pick into the native list, whose own marks may say that it is private.
  assert.equal(
    verdictOf(choice, { ...drawn, over: { ...alone, ...over, autocomplete: "bday-year" } }),
    "refuse:sensitive_field",
  );
  const saysYear: Element = { ...alone, ...over, hidden: true, written: ["Year of birth"] };
  assert.equal(verdictOf(choice, { ...drawn, over: saysYear }), "refuse:sensitive_field");
  const kept: Element = { ...saysYear, written: "unread" };
  assert.equal(verdictOf(choice, { ...drawn, over: kept }), "refuse:sensitive_field");
  assert.equal(verdictOf(choice, { ...drawn, name: "Month of birth" }), "refuse:sensitive_field");
  assert.equal(verdictOf(choice, { ...drawn, role: "switch" }), "refuse:drawn_list");
  const type: Act = { kind: "type", ref: "e6", text: "Grafting" };
  assert.equal(verdictOf(type, drawn), "refuse:acts_elsewhere");
  assert.equal(verdictOf({ kind: "click", ref: "e6" }, drawn), "refuse:drawn_list");
});
