import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Act,
  type ActContext,
  decideAct,
  type Element,
  type GuardPlaybook,
} from "../../src/guard/act.ts";

// Made-up sites and data only (AGENTS.md, rule 8).
const FIELD: Element = {
  role: "textbox",
  name: "First name",
  tag: "input",
  type: "text",
  inForm: true,
};
const SUBMIT: Element = {
  role: "button",
  name: "Continue",
  tag: "button",
  type: "submit",
  inForm: true,
};
const UNTYPED: Element = { role: "button", name: "Continue", tag: "button", inForm: true };
const REVEAL: Element = {
  role: "button",
  name: "Apply for this job",
  tag: "button",
  type: "button",
  inForm: false,
};
const DIV_BUTTON: Element = { role: "button", name: "Send", tag: "div", inForm: false };
const LINK: Element = { role: "link", name: "Privacy", tag: "a", inForm: false };
const FILE: Element = {
  role: "button",
  name: "Attach CV",
  tag: "input",
  type: "file",
  inForm: true,
};
const CHOICE: Element = { role: "combobox", name: "Country", tag: "select", inForm: true };
const BOX: Element = {
  role: "checkbox",
  name: "I agree",
  tag: "input",
  type: "checkbox",
  inForm: true,
};

const TESTED: GuardPlaybook = {
  status: "tested",
  allowedButtons: ["Apply for this job", "Add another"],
  submitRequests: [],
  multiStep: false,
};
const CONTEXT: ActContext = {
  page: "https://boards.greenhouse.example/orchard-lane/jobs/12",
  confirmedSites: ["https://boards.greenhouse.example/orchard-lane/jobs/12"],
  playbook: TESTED,
  applicationFolder: "/workspace/applications/orchard-lane",
};

const verdictOf = (act: Act, element: Element | undefined, context: ActContext = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("typing into a field, choosing an option, ticking a box and scrolling are allowed", () => {
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "Rana" }, FIELD), "allow");
  assert.equal(verdictOf({ kind: "select", ref: "e2", option: "Egypt" }, CHOICE), "allow");
  assert.equal(verdictOf({ kind: "check", ref: "e3", checked: true }, BOX), "allow");
  assert.equal(verdictOf({ kind: "scroll", direction: "down" }, undefined), "allow");
});

void test("typing on a site the person did not confirm hands the tab over", () => {
  const unconfirmed = { ...CONTEXT, confirmedSites: ["https://orchard-lane.example/apply"] };
  assert.equal(
    verdictOf({ kind: "type", ref: "e1", text: "Rana" }, FIELD, unconfirmed),
    "handoff:site_not_confirmed",
  );
});

void test("typing on the confirmed host on another port or over plain http hands the tab over", () => {
  const type: Act = { kind: "type", ref: "e1", text: "Rana" };
  for (const page of [
    "https://boards.greenhouse.example:8443/orchard-lane/jobs/12",
    "http://boards.greenhouse.example/orchard-lane/jobs/12",
  ])
    assert.equal(verdictOf(type, FIELD, { ...CONTEXT, page }), "handoff:site_not_confirmed", page);
});

void test("typing or choosing on the wrong kind of element is refused", () => {
  assert.equal(verdictOf({ kind: "type", ref: "e9", text: "x" }, SUBMIT), "refuse:not_a_field");
  assert.equal(verdictOf({ kind: "select", ref: "e9", option: "x" }, FIELD), "refuse:not_a_choice");
  assert.equal(verdictOf({ kind: "check", ref: "e9", checked: true }, LINK), "refuse:not_a_choice");
  assert.equal(
    verdictOf({ kind: "type", ref: "e9", text: "x" }, undefined),
    "refuse:unknown_element",
  );
});

void test("a click on a button a tested playbook allows, and that submits nothing, is allowed", () => {
  assert.equal(verdictOf({ kind: "click", ref: "e5" }, REVEAL), "allow");
});

void test("every other click hands the tab to the person", () => {
  for (const element of [SUBMIT, UNTYPED, DIV_BUTTON, LINK, { ...REVEAL, name: "Apply now" }])
    assert.equal(
      verdictOf({ kind: "click", ref: "e5" }, element),
      "handoff:button_needs_human",
      element.name,
    );
});

// The owner chose on 2026-12-04, after CodeRabbit on #115, that a click on a list the page draws
// itself is refused as choosing in it is, and the tab stays the agent's (§4.4).
void test("a click on a list the page draws itself is refused, and the tab stays the agent's", () => {
  const drawn: readonly Element[] = [
    { role: "combobox", name: "Country", tag: "div", inForm: true },
    { role: "combobox", name: "Country", tag: "button", type: "button", inForm: true },
    { role: "listbox", name: "Country", tag: "ul", inForm: true },
    { role: "option", name: "Spain", tag: "li", inForm: true },
  ];
  for (const element of drawn)
    assert.equal(
      verdictOf({ kind: "click", ref: "e8" }, element),
      "refuse:drawn_list",
      element.tag,
    );
  // A <select> and its options take the select act, so a click on one goes to the person as before.
  const native: readonly Element[] = [
    { ...CHOICE, tag: "SELECT" },
    { role: "option", name: "Spain", tag: "option", inForm: true },
  ];
  for (const element of native)
    assert.equal(verdictOf({ kind: "click", ref: "e8" }, element), "handoff:button_needs_human");
});

void test("a draft playbook, or none, allows no click at all", () => {
  const draft = { ...CONTEXT, playbook: { ...TESTED, status: "draft" as const } };
  const none = { ...CONTEXT, playbook: undefined };
  for (const context of [draft, none])
    assert.equal(
      verdictOf({ kind: "click", ref: "e5" }, REVEAL, context),
      "handoff:button_needs_human",
    );
});

void test("a submit control is refused even when the playbook lists its name", () => {
  const listed = { ...CONTEXT, playbook: { ...TESTED, allowedButtons: ["Continue"] } };
  for (const element of [SUBMIT, UNTYPED, { ...SUBMIT, tag: "input", type: "image" }])
    assert.equal(
      verdictOf({ kind: "click", ref: "e7" }, element, listed),
      "handoff:button_needs_human",
    );
});

void test("a submit control is found whatever the case of its tag and type", () => {
  const listed = { ...CONTEXT, playbook: { ...TESTED, allowedButtons: ["Continue"] } };
  const capitals: readonly Element[] = [
    { ...SUBMIT, tag: "BUTTON", type: "Submit" },
    { ...SUBMIT, tag: "INPUT", type: "SUBMIT" },
    { ...SUBMIT, tag: "Input", type: "Image" },
  ];
  for (const element of capitals)
    assert.equal(
      verdictOf({ kind: "click", ref: "e7" }, element, listed),
      "handoff:button_needs_human",
      `${element.tag} ${element.type ?? ""}`,
    );
  const box = { ...BOX, role: "checkbox", tag: "INPUT", type: "SUBMIT" };
  assert.equal(verdictOf({ kind: "check", ref: "e3", checked: true }, box), "refuse:not_a_choice");
});

void test("a button whose type HTML does not know submits its form, as a browser does", () => {
  const listed = { ...CONTEXT, playbook: { ...TESTED, allowedButtons: ["Continue"] } };
  assert.equal(
    verdictOf({ kind: "click", ref: "e7" }, { ...SUBMIT, type: "sumbit" }, listed),
    "handoff:button_needs_human",
  );
});

void test("a multi-step advance button is allowed only behind a tested playbook's network hold", () => {
  const steps: GuardPlaybook = {
    status: "tested",
    allowedButtons: ["Continue"],
    submitRequests: ["POST /applications"],
    multiStep: true,
  };
  assert.equal(
    verdictOf({ kind: "click", ref: "e7" }, SUBMIT, { ...CONTEXT, playbook: steps }),
    "allow",
  );
  for (const playbook of [
    { ...steps, submitRequests: [] },
    { ...steps, status: "draft" as const },
    { ...steps, multiStep: false },
  ])
    assert.equal(
      verdictOf({ kind: "click", ref: "e7" }, SUBMIT, { ...CONTEXT, playbook }),
      "handoff:button_needs_human",
    );
});

void test("Enter in a form hands the tab over, and only moving keys are pressed", () => {
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: "Enter" }, FIELD),
    "handoff:button_needs_human",
  );
  assert.equal(verdictOf({ kind: "press", ref: "e1", key: "Tab" }, FIELD), "allow");
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: " " }, REVEAL),
    "handoff:button_needs_human",
  );
});

const keys = (key: string) => verdictOf({ kind: "press", ref: "e1", key }, FIELD);

void test("a key goes only to a field, a list or a box the page builds in, so none passes through another element", () => {
  // A frame, a body, a shadow host or a line of text can pass a key to a field it does not show.
  const arrowOn = (element: Element) =>
    verdictOf({ kind: "press", ref: "e1", key: "ArrowUp" }, element);
  for (const element of [
    { role: "paragraph", name: "", tag: "p", inForm: true },
    { role: "group", name: "Extra", tag: "DIV", inForm: true },
    { role: "iframe", name: "", tag: "iframe", inForm: true },
    { role: "group", name: "Frame", tag: "body", inForm: false },
    { role: "listbox", name: "Year", tag: "div", inForm: true },
    { role: "spinbutton", name: "Year", tag: "year-field", inForm: true },
    { ...REVEAL, name: "Next" },
  ])
    assert.equal(arrowOn(element), "refuse:not_focusable", element.tag);
  for (const element of [FIELD, CHOICE, BOX]) assert.equal(arrowOn(element), "allow");
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: " " }, REVEAL),
    "handoff:button_needs_human",
  );
});

void test("a key that can press a button hands the tab over, and any other key is refused", () => {
  // Enter and Space press a button, and so can an access key with Alt, Control or Meta. Any other
  // key presses none, so the tab stays the agent's, as the owner chose on 2026-12-04 (council on 115).
  for (const key of [
    "Enter",
    "NumpadEnter",
    "\n",
    "\r",
    " ",
    "Space",
    "Shift+Enter",
    "Shift+Space",
  ])
    assert.equal(keys(key), "handoff:button_needs_human", JSON.stringify(key));
  for (const key of ["Alt+s", "Control+Enter", "Meta+a", "ControlOrMeta+Shift+x", "Alt++"])
    assert.equal(keys(key), "handoff:button_needs_human", key);
  for (const key of ["Backspace", "Delete", "a", "PageDown", "F5", "+", "Shift+a", "Shift+Tab"])
    assert.equal(keys(key), "refuse:not_a_moving_key", key);
});

void test("a file uploads only from the application's own folder", () => {
  const upload = (path: string) => verdictOf({ kind: "upload", ref: "e8", path }, FILE);
  assert.equal(upload("/workspace/applications/orchard-lane/cv.pdf"), "allow");
  for (const path of [
    "/workspace/applications/orchard-lane/../kestrel/cv.pdf",
    "/workspace/applications/orchard-lane-2/cv.pdf",
    "/Users/rana/.ssh/id_ed25519",
    "cv.pdf",
    "/workspace/applications/orchard-lane",
  ])
    assert.equal(upload(path), "refuse:outside_application_folder", path);
  assert.equal(upload("/workspace/applications/orchard-lane/..cv.pdf"), "allow");
  const slashes = { ...CONTEXT, applicationFolder: `${CONTEXT.applicationFolder}///` };
  const inside = "/workspace/applications/orchard-lane/cv.pdf";
  assert.equal(verdictOf({ kind: "upload", ref: "e8", path: inside }, FILE, slashes), "allow");
  assert.equal(
    verdictOf(
      { kind: "upload", ref: "e1", path: "/workspace/applications/orchard-lane/cv.pdf" },
      FIELD,
    ),
    "refuse:not_a_file_field",
  );
});

const uploadOf = (path: string) => verdictOf({ kind: "upload", ref: "e8", path }, FILE);

void test("a file a page saved in the application's downloads folder is not uploaded", () => {
  for (const path of [
    "/workspace/applications/orchard-lane/downloads/cv.pdf",
    "/workspace/applications/orchard-lane/downloads/older/cv.pdf",
  ])
    assert.equal(uploadOf(path), "refuse:in_downloads", path);
  assert.equal(uploadOf("/workspace/applications/orchard-lane/downloads-2/cv.pdf"), "allow");
  assert.equal(uploadOf("/workspace/applications/orchard-lane/my-downloads/cv.pdf"), "allow");
});

void test("on LinkedIn or Indeed an act asks what it asks on any other site", () => {
  const type = { kind: "type", ref: "e1", text: "Rana" } as const;
  const linkedIn = "https://www.linkedin.com/jobs/view/12";
  const confirmed = { ...CONTEXT, page: linkedIn, confirmedSites: [linkedIn] };
  assert.equal(verdictOf(type, FIELD, confirmed), "allow");
  assert.equal(verdictOf({ kind: "scroll", direction: "down" }, undefined, confirmed), "allow");
  assert.equal(
    verdictOf({ kind: "click", ref: "e5" }, SUBMIT, confirmed),
    "handoff:button_needs_human",
  );
  const unconfirmed = { ...CONTEXT, page: "https://www.indeed.com/viewjob?jk=12" };
  assert.equal(verdictOf(type, FIELD, unconfirmed), "handoff:site_not_confirmed");
});

void test("a button that calls itself a checkbox or an option is not a choice", () => {
  const disguised: Element = { ...SUBMIT, role: "checkbox" };
  const option: Element = {
    role: "option",
    name: "Send",
    tag: "input",
    type: "submit",
    inForm: true,
  };
  const link: Element = { role: "radio", name: "Next", tag: "a", inForm: false };
  for (const element of [disguised, option, link]) {
    assert.equal(
      verdictOf({ kind: "check", ref: "e3", checked: true }, element),
      "refuse:not_a_choice",
    );
    assert.equal(
      verdictOf({ kind: "select", ref: "e3", option: "x" }, element),
      "refuse:not_a_choice",
    );
  }
});

void test("choosing, ticking and uploading on a site the person did not confirm hand the tab over", () => {
  const unconfirmed = { ...CONTEXT, confirmedSites: ["https://orchard-lane.example/apply"] };
  const cv = "/workspace/applications/orchard-lane/cv.pdf";
  for (const [act, element] of [
    [{ kind: "select", ref: "e2", option: "Egypt" }, CHOICE],
    [{ kind: "check", ref: "e3", checked: true }, BOX],
    [{ kind: "upload", ref: "e8", path: cv }, FILE],
  ] as const)
    assert.equal(verdictOf(act, element, unconfirmed), "handoff:site_not_confirmed", act.kind);
});

void test("a moving key on a site the person did not confirm hands the tab over", () => {
  // An arrow key changes a radio or a number, so every key press asks where it lands, as the
  // owner chose on 2026-12-02.
  const unconfirmed = { ...CONTEXT, confirmedSites: ["https://orchard-lane.example/apply"] };
  for (const key of ["Tab", "ArrowDown", "ArrowUp", "Home", "End", "Escape"])
    assert.equal(
      verdictOf({ kind: "press", ref: "e3", key }, BOX, unconfirmed),
      "handoff:site_not_confirmed",
      key,
    );
  // A key that can press a button goes to the person for that reason, wherever it is.
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: "Enter" }, FIELD, unconfirmed),
    "handoff:button_needs_human",
  );
});

void test("a line break typed into a one-line field is refused, and a text box takes one", () => {
  for (const text of ["Rana\n", "Rana\r", "Rana\u2028"])
    assert.equal(
      verdictOf({ kind: "type", ref: "e1", text }, FIELD),
      "refuse:line_break_in_field",
      JSON.stringify(text),
    );
  const box: Element = { role: "textbox", name: "Cover letter", tag: "textarea", inForm: true };
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "Dear team,\nI write…" }, box), "allow");
});

// Fields only the person fills (README): a password, a date of birth under its group, an ID's number.
const SECRET: Element = {
  role: "textbox",
  name: "Secret",
  tag: "input",
  type: "password",
  inForm: true,
};
const DAY: Element = {
  role: "combobox",
  name: "Day",
  tag: "select",
  inForm: true,
  groups: ["Date of birth"],
};
const CARD: Element = { ...FIELD, name: "Card", autocomplete: "cc-number" };

void test("a field only the person fills is refused, and the tab stays the agent's", () => {
  const acts: readonly [Act, Element][] = [
    [{ kind: "type", ref: "e1", text: "orchard-42" }, SECRET],
    [{ kind: "type", ref: "e2", text: "4000 0000 0000 0002" }, CARD],
    [{ kind: "select", ref: "e3", option: "14" }, DAY],
    [{ kind: "press", ref: "e3", key: "ArrowDown" }, DAY],
    [
      { kind: "check", ref: "e4", checked: true },
      { ...BOX, name: "Yes", groups: ["Bank details"] },
    ],
  ];
  for (const [act, element] of acts)
    assert.equal(verdictOf(act, element), "refuse:sensitive_field", `${act.kind} ${element.name}`);
});

void test("a field a read found the person's takes no text or key, though it now reads as the agent's", () => {
  // A password field the person shows as text, which a read found theirs while it was a password.
  const shownAsText: Element = { ...SECRET, type: "text" };
  const found: Element = { ...shownAsText, persons: true };
  const type: Act = { kind: "type", ref: "e1", text: "orchard-42" };
  assert.equal(verdictOf(type, shownAsText), "allow");
  assert.equal(verdictOf(type, found), "refuse:sensitive_field");
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: "Tab" }, found),
    "refuse:sensitive_field",
  );
  // A click keeps the rules of a click.
  const click: Act = { kind: "click", ref: "e1" };
  assert.equal(verdictOf(click, found), verdictOf(click, shownAsText));
});

void test("a sensitive field is refused before the site is asked, and Enter still goes to the person", () => {
  const unconfirmed = { ...CONTEXT, confirmedSites: ["https://orchard-lane.example/apply"] };
  const type: Act = { kind: "type", ref: "e1", text: "orchard-42" };
  assert.equal(verdictOf(type, SECRET, unconfirmed), "refuse:sensitive_field");
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: "Enter" }, SECRET),
    "handoff:button_needs_human",
  );
  assert.equal(verdictOf(type, { ...SUBMIT, name: "Password" }), "refuse:not_a_field");
});

void test("an upload keeps the file rules alone, since the folder holds no ID or bank detail", () => {
  const idCopy: Element = { ...FILE, name: "ID card" };
  const act: Act = {
    kind: "upload",
    ref: "e5",
    path: "/workspace/applications/orchard-lane/cv.pdf",
  };
  assert.equal(verdictOf(act, idCopy), "allow");
});
