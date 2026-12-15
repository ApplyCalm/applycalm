// The guard's act on a field whose words hold an odd character, which is the person's whatever the
// words say (Question 74; ARCHITECTURE §4.4). Made-up sites and data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, type ActContext, decideAct, type Element } from "../../src/guard/act.ts";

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

const FIELD: Element = { role: "textbox", name: "IB١AN", tag: "input", inForm: true };
const LIST: Element = { role: "combobox", name: "Start١date", tag: "select", inForm: true };
const BOX: Element = {
  role: "checkbox",
  name: "I agree",
  tag: "input",
  type: "checkbox",
  inForm: true,
  groups: ["Terms\u206Aof use"],
};
const FILE: Element = {
  role: "button",
  name: "Attach١CV",
  tag: "input",
  type: "file",
  inForm: true,
};

void test("such a field takes no text, option, tick or key from the agent, and the tab stays the agent's", () => {
  const acts: readonly [Act, Element][] = [
    [{ kind: "type", ref: "e1", text: "GB00ORCH00000000000000" }, FIELD],
    [{ kind: "press", ref: "e1", key: "Tab" }, FIELD],
    [{ kind: "select", ref: "e2", option: "June" }, LIST],
    [{ kind: "check", ref: "e3", checked: true }, BOX],
  ];
  for (const [act, element] of acts)
    assert.equal(verdictOf(act, element), "refuse:sensitive_field", `${act.kind} ${element.name}`);
});

void test("the same field without the odd character is the agent's, and an upload keeps the file rules", () => {
  const type: Act = { kind: "type", ref: "e1", text: "Rana" };
  assert.equal(verdictOf(type, { ...FIELD, name: "First name" }), "allow");
  assert.equal(
    verdictOf(
      { kind: "upload", ref: "e4", path: "/workspace/applications/orchard-lane/cv.pdf" },
      FILE,
    ),
    "allow",
  );
});
