// What the person typed on a form of My profile when the computer has another version by then.
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftOf, isChanged, onto, typing } from "../../src/profile/form-draft.ts";
import type { FormBase } from "../../src/profile/forms.ts";

const BASE: FormBase = {
  fields: { name: "Night map", text: "Drew it.", use: "on" },
  mark: "a",
  skills: [],
  there: new Map(),
};
const now = (fields: Record<string, string>): FormBase => ({
  ...BASE,
  fields: { ...BASE.fields, ...fields },
  mark: "b",
});

void test("a form nobody changed has nothing to save, and typing the same back leaves none", () => {
  assert.equal(isChanged(draftOf(BASE)), false);
  assert.equal(isChanged(typing(draftOf(BASE), { name: "Day map" })), true);
  assert.equal(isChanged(typing(draftOf(BASE), { name: "Night map" })), false);
});

void test("what only one side changed is taken, and a field both changed shows the computer's too", () => {
  const typed = typing(draftOf(BASE), { name: "Day map", use: "" });
  const next = onto(typed, now({ name: "Bus map", text: "Drew all of it." }));
  assert.deepEqual(next.fields, { name: "Day map", text: "Drew all of it.", use: "" });
  assert.deepEqual([next.theirs, next.clashed, next.base.mark], [{ name: "Bus map" }, true, "b"]);
});

void test("the computer's words stay beside a field through a second change of another one", () => {
  const typed = typing(draftOf(BASE), { name: "Day map" });
  const first = onto(typed, now({ name: "Bus map" }));
  const second = onto(first, now({ name: "Bus map", text: "New." }));
  assert.deepEqual([second.theirs, second.fields["text"]], [{ name: "Bus map" }, "New."]);
});

void test("a form that says what the computer has by now leaves nothing to choose", () => {
  const next = onto(typing(draftOf(BASE), { name: "Day map" }), now({ name: "Day map" }));
  assert.deepEqual([next.theirs, next.clashed, isChanged(next)], [{}, false, false]);
});
