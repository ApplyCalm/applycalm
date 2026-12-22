// A button that goes to a form's next step is pressed on any site the person confirmed, with or
// without a playbook, as the owner chose on 2026-12-22 (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ActContext, decideAct, type Element, pressedByBrowser } from "../../src/guard/act.ts";

const PAGE = "https://careers.orchard-lane.example/apply/12";
const CONTEXT: ActContext = {
  page: PAGE,
  confirmedSites: [PAGE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const NEXT: Element = { role: "button", name: "Next", tag: "button", type: "button", inForm: true };

const verdictOf = (element: Element, context: ActContext = CONTEXT) => {
  const decision = decideAct({ kind: "click", ref: "e1" }, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("a step's button is pressed however the page builds it", () => {
  const { type: _, ...untyped } = NEXT;
  for (const element of [
    NEXT,
    untyped,
    { ...NEXT, type: "submit" },
    { ...NEXT, tag: "input" },
    { ...NEXT, tag: "input", type: "submit" },
    { ...untyped, tag: "div" },
    { ...NEXT, name: "إضافة وظيفة أخرى" },
  ])
    assert.equal(verdictOf(element), "allow", JSON.stringify(element));
});

void test("a step's button that is a link, a label, a reset or a file field is the person's", () => {
  const { type: _, ...untyped } = NEXT;
  for (const element of [
    { ...untyped, tag: "a" },
    { ...untyped, tag: "a", role: "link" },
    { ...untyped, tag: "label" },
    { ...NEXT, type: "reset" },
    { ...NEXT, tag: "input", type: "file" },
    { ...NEXT, role: "menuitem" },
  ])
    assert.equal(verdictOf(element), "handoff:button_needs_human", JSON.stringify(element));
});

void test("a step's button in a list, in another control or among the person's fields is refused", () => {
  assert.equal(verdictOf({ ...NEXT, inList: true }), "refuse:drawn_list");
  assert.equal(verdictOf({ ...NEXT, actsElsewhere: true }), "refuse:acts_elsewhere");
  assert.equal(verdictOf({ ...NEXT, persons: true }), "refuse:sensitive_field");
});

void test("no step's button is pressed off the site, or where the page talks to its site by socket", () => {
  assert.equal(verdictOf(NEXT, { ...CONTEXT, confirmedSites: [] }), "handoff:site_not_confirmed");
  assert.equal(verdictOf(NEXT, { ...CONTEXT, bySocket: true }), "handoff:button_needs_human");
});

void test("the browser itself presses a button that can send a form, typed or not", () => {
  const { type: _, ...untyped } = NEXT;
  for (const element of [
    untyped,
    { ...NEXT, type: "submit" },
    { ...NEXT, type: "SUBMIT" },
    { ...NEXT, tag: "input", type: "submit" },
    { ...NEXT, tag: "input", type: "image" },
  ])
    assert.equal(pressedByBrowser(element), true, JSON.stringify(element));
  for (const element of [
    NEXT,
    { ...NEXT, tag: "input" },
    { ...untyped, tag: "div" },
    { ...untyped, tag: "a" },
  ])
    assert.equal(pressedByBrowser(element), false, JSON.stringify(element));
});
