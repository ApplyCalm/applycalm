// What a card names of a step the agent asks to take in the page (ARCHITECTURE §4.4): the words
// the page gives its field, and never another element's.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { ActAt } from "@applycalm/browser-engine/refusals";
import { agreedAt, askedStep, placeOfStep, refusedStep } from "../../src/main/asked-step.ts";

// Made-up data only (AGENTS.md, rule 8).
const at = (control: Partial<ActAt["control"]>): ActAt => ({
  address: "https://jobs.example.com/apply",
  control: { role: "textbox", name: "Email", tag: "input", inForm: true, ...control },
});

void test("each act says what it does, to which field and with what", () => {
  const ref = "e1";
  assert.deepEqual(
    [
      askedStep({ kind: "type", ref, text: "mira@example.com" }, at({})),
      askedStep({ kind: "select", ref, option: "Germany" }, at({ name: "Country" })),
      askedStep({ kind: "check", ref, checked: true }, at({ name: "I agree" })),
      askedStep({ kind: "check", ref, checked: false }, at({ name: "I agree" })),
      askedStep({ kind: "upload", ref, path: "/files/old/../cv.pdf" }, at({ name: "Resume" })),
      askedStep({ kind: "click", ref }, at({ name: "Next" })),
      askedStep({ kind: "press", ref, key: "Tab" }, at({})),
    ],
    [
      { does: "type", field: "Email", about: [], value: "mira@example.com" },
      { does: "choose", field: "Country", about: [], value: "Germany" },
      { does: "tick", field: "I agree", about: [] },
      { does: "untick", field: "I agree", about: [] },
      { does: "attach", field: "Resume", about: [], value: join("/files", "cv.pdf") },
      { does: "pressButton", field: "Next", about: [] },
      { does: "pressKey", field: "Email", about: [], value: "Tab" },
    ],
  );
});

void test("the words around a field stand beside it once, and an unnamed field has none", () => {
  const click = { kind: "click", ref: "e1" } as const;
  const groups = ["Can you work in Egypt?", ""];
  assert.deepEqual(askedStep(click, at({ name: "Yes", groups, beside: "Yes" })), {
    does: "pressButton",
    field: "Yes",
    about: ["Can you work in Egypt?"],
  });
  assert.equal(askedStep(click, at({ name: "", placeholder: "City" })).field, "City");
  assert.deepEqual(askedStep(click, at({ name: " ", beside: "Your city" })), {
    does: "pressButton",
    about: ["Your city"],
  });
  const inside = ["Preferred", "town"];
  assert.equal(askedStep(click, at({ name: "", inside })).field, "Preferred town");
  // Beside a question they may be the answer the list shows.
  assert.equal(askedStep(click, at({ name: "", inside, beside: "Town" })).field, undefined);
});

const named = (option: string) => ({ kind: "select", ref: "e1", option }) as const;

void test("a choice is shown, agreed to and refused by the option the page will choose", () => {
  const morning = { label: "Morning", value: "early", place: 1 };
  const shift = { ...at({ role: "combobox", name: "Shift", tag: "select" }), option: morning };
  assert.equal(askedStep(named("early"), shift).value, "Morning");
  for (const other of [{ label: "Evening" }, { value: "late" }, { place: 2 }])
    assert.notEqual(agreedAt({ ...shift, option: { ...morning, ...other } }), agreedAt(shift));
  assert.equal(refusedStep(named("early"), shift), refusedStep(named("Morning"), shift));
  // The page can put another option above the refused one, which is the same choice still.
  const lower = { ...shift, option: { ...morning, place: 2 } };
  assert.equal(refusedStep(named("early"), lower), refusedStep(named("early"), shift));
  const evening = { ...shift, option: { label: "Evening", value: "late", place: 2 } };
  assert.notEqual(refusedStep(named("late"), evening), refusedStep(named("early"), shift));
});

void test("an option with no words is shown by its value, and clears only with none", () => {
  const list = at({ role: "combobox", name: "Relocate", tag: "select" });
  const shown = (label: string, value: string) =>
    askedStep(named(value), { ...list, option: { label, value, place: 1 } }).value;
  assert.deepEqual(
    [shown("Yes", "yes"), shown("", "yes"), shown(" ", "yes"), shown("", "")],
    ["Yes", "yes", "yes", ""],
  );
});

void test("a yes belongs to one element of one page", () => {
  const place = placeOfStep(at({}));
  const others = [
    at({ name: "Phone" }),
    at({ role: "combobox" }),
    at({ groups: ["Referee"] }),
    { ...at({}), address: "https://jobs.example.com/other" },
  ];
  for (const other of others) assert.notEqual(placeOfStep(other), place);
});

void test("a yes also holds only while the page writes the same words for the field", () => {
  const agreed = agreedAt(at({ written: ["Email"] }));
  assert.equal(agreedAt(at({ written: ["Email"] })), agreed);
  assert.notEqual(agreedAt(at({ written: ["Your referee", "Email"] })), agreed);
  assert.notEqual(agreedAt(at({ name: "Phone", written: ["Email"] })), agreed);
  // A step the person refused stays refused when only the words around it change.
  assert.equal(placeOfStep(at({ written: ["Email"] })), placeOfStep(at({ written: [] })));
});
