import assert from "node:assert/strict";
import { test } from "node:test";
import { type ActContext, decideAct, type Element } from "../../src/guard/act.ts";

// Made-up sites and data only (AGENTS.md, rule 8).
const CONTEXT: ActContext = {
  page: "https://boards.greenhouse.example/orchard-lane/jobs/12",
  confirmedSites: ["https://boards.greenhouse.example/orchard-lane/jobs/12"],
  playbook: undefined,
  applicationFolder: "/workspace/applications/orchard-lane",
};
const BOX: Element = {
  role: "checkbox",
  name: "I agree",
  tag: "input",
  type: "checkbox",
  inForm: true,
};

const tickOf = (element: Element) => {
  const decision = decideAct({ kind: "check", ref: "e8", checked: true }, element, CONTEXT);
  return decision.verdict === "allow" ? "allow" : `${decision.verdict}:${decision.reason}`;
};

// A tick on an option of a list the page draws, or on a box the read shows in one, is a click that
// chooses in it, so it is refused as choosing in it is (§4.4; council on act-found-fields).
void test("ticking an option of a list the page draws, or a box in one, is refused, and the tab stays the agent's", () => {
  const drawn: readonly Element[] = [
    { role: "option", name: "Arabic", tag: "li", inForm: true },
    { role: "option", name: "Arabic", tag: "div", inForm: true, inList: true },
    { ...BOX, name: "English", inList: true },
    { role: "checkbox", name: "English", tag: "div", inForm: true, inList: true },
    { role: "radio", name: "French", tag: "input", type: "radio", inForm: true, inList: true },
    { role: "combobox", name: "Languages", tag: "div", inForm: true },
  ];
  for (const element of drawn)
    assert.equal(tickOf(element), "refuse:drawn_list", `${element.role} ${element.tag}`);
  // A box outside any list, and an option of a <select>, are ticked as before.
  const ticked: readonly Element[] = [
    BOX,
    { role: "option", name: "Arabic", tag: "OPTION", inForm: true, inList: true },
  ];
  for (const element of ticked) assert.equal(tickOf(element), "allow");
});
