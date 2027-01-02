// Which field of a later read is one found the person's before (ARCHITECTURE §4.4). What a real
// page does with its fields is tested in marks.e2e.ts of the desktop app.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seen } from "../src/elements.ts";
import { forgetFound, isDrawnAgain, noneFound, noteOpen, openBefore } from "../src/marks.ts";

const field = (name: string, more: Partial<Seen> = {}): Seen => ({
  role: "textbox",
  name,
  ...more,
});

void test("a field drawn again keeps its mark by its role and name, whatever stands around it", () => {
  const own = field("Kennitala", { groups: ["Um þig"] });
  for (const name of [
    "Kennitala",
    "KENNITALA",
    "Kennitala *",
    "Kennitala (staðfest)",
    "Kennitala: ",
  ])
    assert.equal(isDrawnAgain(own, field(name)), true, name);
  for (const name of ["Nafn", "Kennitala maka", ""])
    assert.equal(isDrawnAgain(own, field(name)), false, name);
  assert.equal(isDrawnAgain(own, { ...own, role: "combobox" }), false);
});

void test("a name that tells nothing of what is asked needs the same words around it", () => {
  for (const name of ["", "Number", "Your answer", "Value"]) {
    const own = field(name, { groups: ["Kennitala"], beside: "Kennitala" });
    assert.equal(isDrawnAgain(own, { ...own }), true, name);
    assert.equal(isDrawnAgain(own, { ...own, groups: ["Nafn"] }), false, name);
    assert.equal(isDrawnAgain(own, { ...own, beside: "Nafn" }), false, name);
  }
  const yes = { role: "radio", name: "Já", groups: ["Ertu með fötlun?"] };
  assert.equal(isDrawnAgain(yes, { ...yes }), true);
  assert.equal(isDrawnAgain(yes, { ...yes, groups: ["Ertu með bílpróf?"] }), false);
});

void test("the parts of a box a person could write in are known by its role and name", () => {
  const found = noneFound();
  const own = field("Kennitala");
  assert.equal(openBefore(found, "e1", own), 0);
  noteOpen(found, own, 2);
  noteOpen(found, own, 1);
  // A new connection gives it another ref.
  assert.equal(openBefore(found, "e7", field("Kennitala")), 2);
  assert.equal(openBefore(found, "e7", field("Nafn")), 0);
});

void test("a new document forgets every field found the person's", () => {
  const found = noneFound();
  found.theirs.set("e1", "textbox\nKennitala");
  found.guarded.set("e1", "textbox\nKennitala");
  found.marked.compared.add("e2");
  noteOpen(found, field("Kennitala"), 1);
  forgetFound(found);
  assert.deepEqual(found, noneFound());
});
