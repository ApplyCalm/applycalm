import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, type ActContext, decideAct, type Element } from "../../src/guard/act.ts";

// Made-up sites and data only (AGENTS.md, rule 8).
const SITE = "https://boards.greenhouse.example/orchard-lane/jobs/12";
const CONTEXT: ActContext = {
  page: SITE,
  confirmedSites: [SITE],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const HOURS: Element = {
  role: "slider",
  name: "Hours a week",
  tag: "INPUT",
  type: "range",
  inForm: true,
};
const TYPE: Act = { kind: "type", ref: "e1", text: "20" };

const verdictOf = (act: Act, element: Element, context = CONTEXT) => {
  const decision = decideAct(act, element, context);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

void test("a number is typed onto the browser's own slider, and onto no other", () => {
  assert.equal(verdictOf(TYPE, HOURS), "allow");
  // A slider the page draws of parts takes no text.
  assert.equal(verdictOf(TYPE, { ...HOURS, tag: "DIV" }), "refuse:not_a_field");
  assert.equal(verdictOf(TYPE, { ...HOURS, type: "color" }), "refuse:not_a_field");
  // The page gives it the role of a button.
  assert.equal(verdictOf(TYPE, { ...HOURS, role: "button" }), "refuse:not_a_field");
});

void test("a slider is judged as any field the agent types in", () => {
  assert.equal(verdictOf(TYPE, { ...HOURS, name: "Year of birth" }), "refuse:sensitive_field");
  assert.equal(verdictOf(TYPE, { ...HOURS, actsElsewhere: true }), "refuse:acts_elsewhere");
  assert.equal(verdictOf({ ...TYPE, text: "2\n0" }, HOURS), "refuse:line_break_in_field");
  const elsewhere = { ...CONTEXT, confirmedSites: [] };
  assert.equal(verdictOf(TYPE, HOURS, elsewhere), "handoff:site_not_confirmed");
});
