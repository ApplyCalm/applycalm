import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, type ActContext, decideAct, type Element } from "../../src/guard/act.ts";

// Made-up sites and data only (AGENTS.md, rule 8).
const CONTEXT: ActContext = {
  page: "https://orchard-lane.example/jobs/12/apply",
  confirmedSites: ["https://orchard-lane.example/jobs/12/apply"],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const YES: Element = {
  role: "button",
  name: "Yes",
  groups: ["Are you authorised to work in Egypt?"],
  tag: "button",
  type: "button",
  inForm: true,
  showsAnswer: true,
};
/** `YES` built on `tag`, which is no button of the browser's own and so has no type. */
const drawnOn = (tag: string): Element => {
  const { type: _type, ...rest } = YES;
  return { ...rest, tag };
};
const TICK: Act = { kind: "check", ref: "e4", checked: true };

const verdictOf = (act: Act, element: Element, context = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("a button that shows an answer is ticked on a confirmed site with no playbook", () => {
  const answers: readonly Element[] = [
    YES,
    { ...YES, role: "radio" },
    { ...YES, role: "checkbox" },
    { ...YES, role: "switch" },
    { ...YES, tag: "INPUT", type: "Button" },
    drawnOn("div"),
  ];
  for (const element of answers)
    assert.equal(verdictOf(TICK, element), "allow", `${element.role} ${element.tag}`);
  assert.equal(
    verdictOf(TICK, YES, { ...CONTEXT, confirmedSites: [] }),
    "handoff:site_not_confirmed",
  );
});

void test("a button that shows no answer, submits, or leads away is never ticked", () => {
  const others: readonly Element[] = [
    { ...YES, showsAnswer: false },
    { ...YES, role: "radio", showsAnswer: false },
    { ...YES, type: "submit" },
    drawnOn("button"),
    { ...drawnOn("button"), inForm: false },
    { ...YES, type: "reset" },
    { ...YES, role: "checkbox", type: "submit" },
    { ...YES, tag: "input", type: "image" },
    drawnOn("a"),
    drawnOn("label"),
    { ...YES, role: "tab" },
  ];
  for (const element of others)
    assert.equal(
      verdictOf(TICK, element),
      "refuse:not_a_choice",
      `${element.role} ${element.tag} ${element.type ?? "none"}`,
    );
});

void test("an answer button in a list, of a private question, or inside another control is refused", () => {
  assert.equal(verdictOf(TICK, { ...YES, inList: true }), "refuse:drawn_list");
  assert.equal(
    verdictOf(TICK, { ...YES, groups: ["Bank account number"] }),
    "refuse:sensitive_field",
  );
  assert.equal(verdictOf(TICK, { ...YES, actsElsewhere: true }), "refuse:acts_elsewhere");
});

void test("a question in plain text before the buttons is read as its group's name is", () => {
  const { groups: _groups, ...bare } = YES;
  const january = { ...bare, name: "January" };
  assert.equal(verdictOf(TICK, { ...january, beside: "Month of birth" }), "refuse:sensitive_field");
  assert.equal(verdictOf(TICK, { ...january, beside: "شهر الميلاد" }), "refuse:sensitive_field");
  assert.equal(verdictOf(TICK, { ...january, beside: "When can you start?" }), "allow");
  assert.equal(verdictOf(TICK, { ...bare, beside: "Do you hold a passport?" }), "allow");
});

void test("a button named for sending is no answer, whatever the page says of it", () => {
  const click = { kind: "click", ref: "e4" } as const;
  for (const name of ["Submit application", "تقديم الطلب"]) {
    assert.equal(verdictOf(TICK, { ...YES, name }), "refuse:not_a_choice", name);
    assert.equal(verdictOf(click, { ...YES, name }), "handoff:button_needs_human", name);
  }
  // Next goes a step on whatever the page says of it, so it is clicked and never ticked (steps.ts).
  assert.equal(verdictOf(TICK, { ...YES, name: "Next" }), "refuse:not_a_choice");
  assert.equal(verdictOf(click, { ...YES, name: "Next" }), "allow");
  for (const role of ["checkbox", "radio", "switch"])
    assert.equal(
      verdictOf(TICK, { ...YES, role, name: "Submit application" }),
      "refuse:not_a_choice",
      role,
    );
  // A read leaves out a name past 900 characters, so one it does not show may say anything.
  assert.equal(verdictOf(TICK, { ...YES, name: "" }), "refuse:not_a_choice");
  // A box may show no name for the same reason, and then the words the page wrote for it tell.
  const long: Element = { ...YES, role: "checkbox", name: "" };
  const terms = "and I accept the terms ".repeat(50);
  assert.equal(
    verdictOf(TICK, { ...long, written: [`Submit application ${terms}`] }),
    "refuse:not_a_choice",
  );
  assert.equal(verdictOf(TICK, { ...long, written: [`I have read this ${terms}`] }), "allow");
  // One of its names that sends is enough, whatever the others say.
  assert.equal(
    verdictOf(TICK, { ...long, written: [`Submit application ${terms}`, "I agree"] }),
    "refuse:not_a_choice",
  );
  // A box that agrees to messages is a choice by its role.
  assert.equal(verdictOf(TICK, { ...YES, role: "checkbox", name: "Send me news" }), "allow");
});

void test("a button whose name ends a form in any language is no answer, though English says it too", () => {
  const groups = ["Come valuti la tua esperienza?"];
  assert.equal(verdictOf(TICK, { ...YES, name: "Buona", groups }), "refuse:needs_meaning");
  for (const name of ["Fine", "Fine *", "FINE", "Fine Arts"])
    assert.equal(verdictOf(TICK, { ...YES, name, groups }), "refuse:not_a_choice", name);
});

void test("a click on an answer button is refused, as a second one could clear the answer", () => {
  assert.equal(verdictOf({ kind: "click", ref: "e4" }, YES), "refuse:answer_button");
  assert.equal(
    verdictOf({ kind: "click", ref: "e4" }, { ...YES, type: "submit" }),
    "handoff:button_needs_human",
  );
});
