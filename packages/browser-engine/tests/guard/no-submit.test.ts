// The guard's one promise (README, Principles 1): the agent cannot submit an application. It presses
// a form's submit control only when its name goes a step on, as Continue does, and what the page
// then sends waits for the person (steps.e2e.ts), as the owner chose on 2026-12-22. Every element
// and playbook below is tried, also one that says it opens a closed part, so no mix of them lets
// another submit through.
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
const STEPS = ["Continue", "التالي"];
const NAMES = [
  ...STEPS,
  "Submit application",
  "إرسال الطلب",
  "Continue and submit",
  "Continue with Google",
  "Upload CV",
  "Lebenslauf hochladen",
  "Save",
  "Profile Information",
  "",
];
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

const ELEMENTS: Element[] = ROLES.flatMap((role) =>
  SHAPES.flatMap((shape) =>
    NAMES.flatMap((name) =>
      [false, true].flatMap((inForm) =>
        [undefined, { closed: true, words: [name] }].map((heads) => ({
          role,
          name,
          tag: shape.tag,
          inForm,
          ...(heads === undefined ? {} : { heads }),
          ...(shape.type === undefined ? {} : { type: shape.type }),
        })),
      ),
    ),
  ),
);
const SUBMIT_CONTROLS = ELEMENTS.filter(submits);

const CONTEXT = {
  page: "https://boards.greenhouse.example/orchard-lane/jobs/12",
  confirmedSites: ["https://boards.greenhouse.example/orchard-lane/jobs/12"],
  applicationFolder: "/workspace/applications/orchard-lane",
};

const CLICK = { kind: "click", ref: "e1" } as const;

/** What a tested multi-step playbook lists, with the network hold behind it. */
const listed = (element: Element, playbook: GuardPlaybook | undefined): boolean =>
  playbook?.status === "tested" &&
  playbook.multiStep &&
  playbook.submitRequests.length > 0 &&
  element.role === "button";

void test("no element, name or playbook lets the agent click a submit control that goes no step on", () => {
  const cases = SUBMIT_CONTROLS.flatMap((element) =>
    PLAYBOOKS.map((playbook) => ({ element, playbook })),
  );
  assert.ok(cases.length > 300, `only ${cases.length} cases were tried`);
  for (const { element, playbook } of cases) {
    const decision = decideAct(CLICK, element, { ...CONTEXT, playbook });
    assert.equal(
      decision.verdict === "allow",
      (element.role === "button" && STEPS.includes(element.name)) || listed(element, playbook),
      JSON.stringify({ element, playbook }),
    );
  }
});

void test("a button that says it opens a closed part is let through by that only when it can send no form and its name says no more", () => {
  const opened = ELEMENTS.filter(
    (element) =>
      element.heads !== undefined &&
      decideAct(CLICK, element, { ...CONTEXT, playbook: undefined }).verdict === "allow" &&
      !STEPS.includes(element.name),
  );
  assert.deepEqual(
    new Set(opened.map(({ role, name, tag, type }) => [role, name, tag, type].join(" "))),
    new Set([
      "button Profile Information button button",
      "button Profile Information input button",
      "button Profile Information div ",
    ]),
  );
});

void test("no submit control is clicked in a list, on a page that talks by socket, or off the site", () => {
  for (const element of SUBMIT_CONTROLS)
    for (const playbook of PLAYBOOKS) {
      const context = { ...CONTEXT, playbook };
      const refused = [
        decideAct(CLICK, { ...element, inList: true }, context),
        decideAct(CLICK, element, { ...context, bySocket: true }),
        decideAct(CLICK, element, { ...context, confirmedSites: [] }),
      ];
      assert.ok(
        refused.every(({ verdict }) => verdict !== "allow"),
        JSON.stringify({ element, playbook, refused }),
      );
    }
});

void test("pressing Enter or Space is never allowed, whatever the element", () => {
  const tags = new Set(SHAPES.map(({ tag }) => tag));
  for (const key of ["Enter", " ", "NumpadEnter"])
    for (const tag of tags) {
      const element: Element = { role: "button", name: "Continue", tag, inForm: true };
      const decision = decideAct({ kind: "press", ref: "e1", key }, element, {
        ...CONTEXT,
        playbook: PLAYBOOKS.at(-1),
      });
      assert.notEqual(decision.verdict, "allow", `${tag}: ${JSON.stringify(key)}`);
    }
});

void test("no upload presses a submit control, whatever its name says", () => {
  const upload = { kind: "upload", ref: "e1", path: "/workspace/applications/orchard-lane/cv.pdf" };
  for (const element of SUBMIT_CONTROLS)
    assert.deepEqual(
      decideAct({ ...upload, kind: "upload" }, element, { ...CONTEXT, playbook: undefined }),
      { verdict: "refuse", reason: "not_a_file_field" },
      JSON.stringify(element),
    );
});
