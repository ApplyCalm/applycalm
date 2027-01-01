// What the agent may do with a button whose own marks say that it opens a list box (ARCHITECTURE
// §4.4). It chooses in the list, and never presses the button.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, type ActContext, decideAct, type Element } from "../../src/guard/act.ts";

const COUNTRY: Element = {
  role: "button",
  name: "Country –Select–",
  tag: "button",
  type: "button",
  inForm: true,
  opensList: true,
};
const SITE = "https://orchard-lane.example/apply";
const CONTEXT: ActContext = {
  page: SITE,
  confirmedSites: [SITE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const SELECT: Act = { kind: "select", ref: "e1", option: "Testland" };

const verdictOf = (act: Act, element: Element, context: ActContext = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("a button that says it opens a list box is chosen in, on a confirmed site", () => {
  assert.equal(verdictOf(SELECT, COUNTRY), "allow");
  assert.equal(verdictOf(SELECT, { ...COUNTRY, tag: "DIV" }), "allow");
  assert.equal(
    verdictOf(SELECT, COUNTRY, { ...CONTEXT, confirmedSites: [] }),
    "handoff:site_not_confirmed",
  );
});

void test("a button with no such mark, one that sends its form and a link are not chosen in", () => {
  const { opensList: _, ...plain } = COUNTRY;
  const { type: _type, ...typeless } = COUNTRY;
  const refused: Element[] = [
    plain,
    { ...COUNTRY, type: "submit" },
    { ...COUNTRY, type: "reset" },
    typeless,
    { ...COUNTRY, tag: "input", type: "submit" },
    { ...COUNTRY, tag: "a" },
    { ...COUNTRY, role: "link", tag: "a" },
    { ...COUNTRY, role: "menuitem", tag: "div" },
  ];
  for (const element of refused) assert.equal(verdictOf(SELECT, element), "refuse:not_a_choice");
});

const CLICK: Act = { kind: "click", ref: "e1" };
const PERSONS = "handoff:button_needs_human";

void test("a click on the button is refused where a choice in its list works, so the tab stays the agent's", () => {
  for (const element of [
    COUNTRY,
    { ...COUNTRY, tag: "div" },
    { ...COUNTRY, tag: "input" },
    { ...COUNTRY, inForm: false },
    // The choice works once the agent says what the list asks.
    { ...COUNTRY, name: "Land auswählen" },
  ])
    assert.equal(verdictOf(CLICK, element), "refuse:list_button", JSON.stringify(element));
  assert.equal(verdictOf(SELECT, { ...COUNTRY, name: "Land auswählen" }), "refuse:needs_meaning");
});

void test("a click goes to the person where no choice works either", () => {
  const { opensList: _, ...plain } = COUNTRY;
  const { type: _type, ...typeless } = COUNTRY;
  for (const element of [
    plain,
    { ...COUNTRY, type: "submit" },
    { ...COUNTRY, type: "reset" },
    typeless,
    { ...COUNTRY, tag: "a" },
    { ...COUNTRY, role: "link", tag: "a" },
    { ...COUNTRY, role: "menuitem", tag: "div" },
    { ...COUNTRY, actsElsewhere: true },
    { ...COUNTRY, name: "Month of birth" },
    { ...COUNTRY, persons: true },
  ])
    assert.equal(verdictOf(CLICK, element), PERSONS, JSON.stringify(element));
  assert.equal(verdictOf(CLICK, COUNTRY, { ...CONTEXT, confirmedSites: [] }), PERSONS);
});

void test("a list the words beside it make the person's gets nothing, by a click or a choice", () => {
  const month = { ...COUNTRY, name: "Month" };
  // A click reads no words beside the button. It opens no list, and names the choice to make.
  assert.equal(verdictOf(CLICK, month), "refuse:list_button");
  assert.equal(verdictOf(SELECT, { ...month, beside: "Date of birth" }), "refuse:sensitive_field");
});

void test("a button a tested playbook lists is pressed as before, also when it opens a list", () => {
  const playbook = {
    status: "tested",
    allowedButtons: [COUNTRY.name],
    submitRequests: [],
    multiStep: false,
  } as const;
  assert.equal(verdictOf(CLICK, COUNTRY, { ...CONTEXT, playbook }), "allow");
  assert.equal(
    verdictOf(CLICK, COUNTRY, { ...CONTEXT, playbook: { ...playbook, status: "draft" } }),
    "refuse:list_button",
  );
});

void test("the button takes no tick or words, and a list only the person fills stays theirs", () => {
  assert.equal(
    verdictOf({ kind: "check", ref: "e1", checked: true }, COUNTRY),
    "refuse:not_a_choice",
  );
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "a" }, COUNTRY), "refuse:not_a_field");
  assert.equal(
    verdictOf({ kind: "press", ref: "e1", key: "ArrowDown" }, COUNTRY),
    "refuse:not_focusable",
  );
  assert.equal(verdictOf(SELECT, { ...COUNTRY, name: "Month of birth" }), "refuse:sensitive_field");
  assert.equal(verdictOf(SELECT, { ...COUNTRY, persons: true }), "refuse:sensitive_field");
  assert.equal(verdictOf(SELECT, { ...COUNTRY, actsElsewhere: true }), "refuse:drawn_list");
  assert.equal(
    verdictOf({ ...SELECT, option: "Testland\nSubmit" }, COUNTRY),
    "refuse:line_break_in_field",
  );
});

void test("the words beside the button, its groups and its name are judged as a drawn list's", () => {
  const theirs: Partial<Element>[] = [
    { name: "Month", beside: "Date of birth" },
    { name: "الشهر", beside: "تاريخ الميلاد" },
    { name: "Choose one", beside: "Passport number" },
    { name: "اختر", beside: "رقم الهوية" },
    { name: "Choose one", beside: "Bank" },
    { name: "اختر", beside: "البنك" },
    { name: "Month", groups: ["Date of birth"] },
    { name: "Bank" },
    { name: "البنك" },
    { name: "Choose one", beside: "Do you hold a passport number?" },
  ];
  for (const words of theirs)
    assert.equal(verdictOf(SELECT, { ...COUNTRY, ...words }), "refuse:sensitive_field");
  assert.equal(verdictOf(SELECT, { ...COUNTRY, name: "Choose one", beside: "Season" }), "allow");
  assert.equal(verdictOf(SELECT, { ...COUNTRY, name: "اختر", beside: "الموسم" }), "allow");
});
