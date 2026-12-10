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
void test("typing, ticking or choosing on an element whose act Playwright passes to another is refused", () => {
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
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "Rana" }, span), "refuse:not_a_field");
  assert.equal(
    verdictOf({ kind: "check", ref: "e2", checked: true }, toggle),
    "refuse:not_a_choice",
  );
  assert.equal(
    verdictOf({ kind: "select", ref: "e2", option: "Yes" }, toggle),
    "refuse:not_a_choice",
  );
  // The same elements, when the act stays on them, are allowed as before.
  const typed = { ...span, actsElsewhere: false };
  const ticked = { ...toggle, actsElsewhere: false };
  assert.equal(verdictOf({ kind: "type", ref: "e1", text: "Rana" }, typed), "allow");
  assert.equal(verdictOf({ kind: "check", ref: "e2", checked: true }, ticked), "allow");
});
