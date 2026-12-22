import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type ActContext,
  decideAct,
  type Element,
  type GuardPlaybook,
} from "../../src/guard/act.ts";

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
    { role: "option", name: "French", tag: "OPTION", inForm: true, inList: true },
    { role: "option", name: "French", tag: "OPTION", inForm: true },
  ];
  for (const element of drawn)
    assert.equal(tickOf(element), "refuse:drawn_list", `${element.role} ${element.tag}`);
  // A box outside any list is ticked as before.
  assert.equal(tickOf(BOX), "allow");
});

void test("an allowed button click is refused off a confirmed site or when it acts elsewhere", () => {
  const tested: GuardPlaybook = {
    status: "tested",
    allowedButtons: ["Apply for this job"],
    submitRequests: [],
    multiStep: false,
  };
  const reveal: Element = {
    role: "button",
    name: "Apply for this job",
    tag: "button",
    type: "button",
    inForm: false,
  };
  const click = { kind: "click", ref: "e5" } as const;
  const onSite = { ...CONTEXT, playbook: tested };
  assert.deepEqual(decideAct(click, reveal, onSite), { verdict: "allow" });
  assert.deepEqual(
    decideAct(click, reveal, { ...onSite, confirmedSites: ["https://orchard-lane.example/apply"] }),
    { verdict: "handoff", reason: "site_not_confirmed" },
  );
  assert.deepEqual(decideAct(click, { ...reveal, actsElsewhere: true }, onSite), {
    verdict: "refuse",
    reason: "acts_elsewhere",
  });
  assert.deepEqual(decideAct(click, { ...reveal, written: ["Apply for this job\u200b"] }, onSite), {
    verdict: "refuse",
    reason: "sensitive_field",
  });
  assert.deepEqual(decideAct(click, { ...reveal, persons: true }, onSite), {
    verdict: "refuse",
    reason: "sensitive_field",
  });
  assert.deepEqual(decideAct(click, { ...reveal, inList: true }, onSite), {
    verdict: "refuse",
    reason: "drawn_list",
  });
  assert.deepEqual(
    decideAct(
      click,
      { role: "button", name: "Apply for this job", tag: "a", inForm: false },
      onSite,
    ),
    {
      verdict: "handoff",
      reason: "button_needs_human",
    },
  );
  for (const tag of ["label", "area", "iframe", "object", "embed"]) {
    assert.deepEqual(
      decideAct(click, { role: "button", name: "Apply for this job", tag, inForm: false }, onSite),
      { verdict: "handoff", reason: "button_needs_human" },
    );
  }
});

void test("a submit button inside a custom list hands over immediately", () => {
  const click = { kind: "click", ref: "e5" } as const;
  const tested: GuardPlaybook = {
    status: "tested",
    allowedButtons: ["Apply for this job"],
    submitRequests: [],
    multiStep: false,
  };
  for (const pb of [
    undefined,
    { ...tested, status: "draft" as const },
    tested,
    { ...tested, multiStep: true, submitRequests: ["POST /apply"] },
  ]) {
    assert.deepEqual(
      decideAct(
        click,
        {
          role: "button",
          name: "Apply for this job",
          tag: "button",
          type: "submit",
          inForm: true,
          inList: true,
        },
        { ...CONTEXT, playbook: pb },
      ),
      { verdict: "handoff", reason: "button_needs_human" },
    );
  }
});

void test("file inputs, reset controls, and multi-step buttons without request holds hand over", () => {
  const click = { kind: "click", ref: "e5" } as const;
  const tested: GuardPlaybook = {
    status: "tested",
    allowedButtons: ["Apply for this job"],
    submitRequests: [],
    multiStep: false,
  };
  const onSite = { ...CONTEXT, playbook: tested };
  for (const el of [
    { role: "button", name: "Apply for this job", tag: "input", type: "file", inForm: true },
    { role: "button", name: "Apply for this job", tag: "input", type: "reset", inForm: true },
    { role: "button", name: "Apply for this job", tag: "button", type: "reset", inForm: true },
  ]) {
    assert.deepEqual(decideAct(click, el, onSite), {
      verdict: "handoff",
      reason: "button_needs_human",
    });
  }
  assert.deepEqual(
    decideAct(
      click,
      { role: "button", name: "Apply for this job", tag: "input", type: "button", inForm: true },
      onSite,
    ),
    { verdict: "allow" },
  );
  const multiNoHold: GuardPlaybook = {
    status: "tested",
    allowedButtons: ["Review"],
    submitRequests: [],
    multiStep: true,
  };
  for (const el of [
    { role: "button", name: "Review", tag: "button", type: "button", inForm: true },
    { role: "button", name: "Review", tag: "div", inForm: true },
  ]) {
    assert.deepEqual(decideAct(click, el, { ...CONTEXT, playbook: multiNoHold }), {
      verdict: "handoff",
      reason: "button_needs_human",
    });
  }
});

void test("selecting an option with a line break is refused on non-select comboboxes and allowed on native select", () => {
  assert.deepEqual(
    decideAct(
      { kind: "select", ref: "e9", option: "London\nUK" },
      { role: "combobox", name: "Location", tag: "input", inForm: true },
      CONTEXT,
    ),
    { verdict: "refuse", reason: "line_break_in_field" },
  );
  assert.deepEqual(
    decideAct(
      { kind: "select", ref: "e9", option: "London\nUK" },
      { role: "combobox", name: "Location", tag: "select", inForm: true },
      CONTEXT,
    ),
    { verdict: "allow" },
  );
});
