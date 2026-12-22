// A field the guard knows only by the words beside it, as Lever writes a question (ARCHITECTURE
// §4.4). Made-up words only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, decideAct, type Element } from "../../src/guard/act.ts";

const PAGE = "https://jobs.lever.example/cedar-works/1/apply";
const NAMELESS: Element = { role: "textbox", name: "", tag: "textarea", inForm: true };

/** What the guard says of `act` on a field like `field` with `beside` written beside it. */
const verdictOf = (act: Act, beside: string, field: Partial<Element> = {}) => {
  const decision = decideAct(
    act,
    { ...NAMELESS, ...field, beside },
    {
      page: PAGE,
      confirmedSites: [PAGE],
      playbook: undefined,
      applicationFolder: "/workspace/applications/cedar-works",
    },
  );
  return decision.verdict === "allow" ? "allow" : decision.reason;
};
const TYPE: Act = { kind: "type", ref: "e1", text: "K7731905" };

void test("words beside a field that ask for what only the person fills keep the agent out of it", () => {
  assert.equal(verdictOf(TYPE, "Passport number ✱"), "sensitive_field");
  assert.equal(verdictOf(TYPE, "تاريخ الميلاد", { name: "Type your response" }), "sensitive_field");
  assert.equal(verdictOf({ kind: "press", ref: "e1", key: "End" }, "IBAN"), "sensitive_field");
  const list = { role: "combobox", tag: "select" };
  assert.equal(
    verdictOf({ kind: "select", ref: "e1", option: "14" }, "Day of birth", list),
    "sensitive_field",
  );
  // The mark Lever puts after a required question is no part of it, and neither is a date's part.
  for (const asks of ["Bank ✱", "رقم الرخصة ✱", "Date of birth ✱ Month", "تاريخ الميلاد السنة"])
    assert.equal(verdictOf(TYPE, asks), "sensitive_field", asks);
  // A character no reader sees makes the words read one way to a person and another to the guard.
  assert.equal(verdictOf(TYPE, `Pass${String.fromCodePoint(0x200b)}port`), "sensitive_field");
});

void test("words beside a field that ask for anything else, or only whether the person holds a passport, leave it to the agent", () => {
  assert.equal(verdictOf(TYPE, "Which team suits you? ✱"), "allow");
  const list = { role: "combobox", tag: "select" };
  for (const held of [
    "Do you hold a passport?",
    "Do you have a bank account? ✱",
    "هل لديك حساب بنكي؟ ✱",
  ])
    assert.equal(
      verdictOf({ kind: "select", ref: "e1", option: "Yes" }, held, list),
      "allow",
      held,
    );
});

void test("a short name is read with the words beside it, as with a group's name", () => {
  const asks = [
    ["Passport", "Number"],
    ["جواز السفر", "الرقم"],
    ["Card details", "Number"],
    ["Card", "Expiry"],
    ["الميلاد", "التاريخ"],
  ] as const;
  for (const [beside, name] of asks)
    assert.equal(verdictOf(TYPE, beside, { name }), "sensitive_field", `${beside}: ${name}`);
  assert.equal(verdictOf(TYPE, "Phone", { name: "Number" }), "allow");
  assert.equal(verdictOf(TYPE, "Graduation", { name: "Year" }), "allow");
});
