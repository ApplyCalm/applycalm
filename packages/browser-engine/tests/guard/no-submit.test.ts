// The guard's one promise (README, Principles 1): the agent cannot press a form's submit control.
// Every element and playbook below is tried, so no mix of them lets a submit through.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decideAct, type Element, type GuardPlaybook } from "../../src/guard/act.ts";

const ROLES = ["button", "link", "textbox", "checkbox", "generic", "menuitem"];
const SHAPES = [
  { tag: "button", type: undefined },
  { tag: "button", type: "submit" },
  { tag: "button", type: "button" },
  { tag: "button", type: "reset" },
  { tag: "input", type: "submit" },
  { tag: "input", type: "image" },
  { tag: "input", type: "button" },
  { tag: "div", type: undefined },
  { tag: "a", type: undefined },
];
const NAMES = ["Continue", "Submit application", "إرسال الطلب"];
const PLAYBOOKS: (GuardPlaybook | undefined)[] = [undefined];
for (const status of ["draft", "tested"] as const)
  for (const multiStep of [false, true])
    for (const submitRequests of [[], ["POST /applications"]])
      PLAYBOOKS.push({ status, allowedButtons: NAMES, submitRequests, multiStep });

function submits(element: Element): boolean {
  if (element.tag === "input") return element.type === "submit" || element.type === "image";
  return (
    element.tag === "button" &&
    (element.type === "submit" || (element.type === undefined && element.inForm))
  );
}

const SUBMIT_CONTROLS: Element[] = ROLES.flatMap((role) =>
  SHAPES.flatMap((shape) =>
    NAMES.flatMap((name) =>
      [false, true].map((inForm) => ({
        role,
        name,
        tag: shape.tag,
        inForm,
        ...(shape.type === undefined ? {} : { type: shape.type }),
      })),
    ),
  ),
).filter(submits);

const CONTEXT = {
  page: "https://boards.greenhouse.example/orchard-lane/jobs/12",
  confirmedSites: ["https://boards.greenhouse.example/orchard-lane/jobs/12"],
  applicationFolder: "/workspace/applications/orchard-lane",
};

/** The one case layer 2 lets through: a tested multi-step playbook with the network hold behind it. */
const held = (element: Element, playbook: GuardPlaybook | undefined): boolean =>
  playbook?.status === "tested" &&
  playbook.multiStep &&
  playbook.submitRequests.length > 0 &&
  element.role === "button";

void test("no element, name or playbook lets the agent click a submit control outside the held step", () => {
  const cases = SUBMIT_CONTROLS.flatMap((element) =>
    PLAYBOOKS.map((playbook) => ({ element, playbook })),
  );
  assert.ok(cases.length > 300, `only ${cases.length} cases were tried`);
  for (const { element, playbook } of cases) {
    const decision = decideAct({ kind: "click", ref: "e1" }, element, { ...CONTEXT, playbook });
    assert.equal(
      decision.verdict === "allow",
      held(element, playbook),
      JSON.stringify({ element, playbook }),
    );
  }
});

void test("pressing Enter or Space is never allowed, whatever the element", () => {
  for (const key of ["Enter", " ", "NumpadEnter"])
    for (const shape of SHAPES) {
      const element: Element = { role: "button", name: "Continue", tag: shape.tag, inForm: true };
      const decision = decideAct({ kind: "press", ref: "e1", key }, element, {
        ...CONTEXT,
        playbook: PLAYBOOKS.at(-1),
      });
      assert.notEqual(decision.verdict, "allow", key);
    }
});
