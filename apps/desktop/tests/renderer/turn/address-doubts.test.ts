// What makes an address stand apart on Your turn: only facts ApplyCalm holds. Made-up names.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addressDoubts, namesEmployer } from "../../../src/renderer/turn/address-doubts.ts";

const REACHED = {
  company: "Kestrel Labs",
  address: "https://jobs.kestrel.example/apply/7",
  linked: true,
  again: false,
  chosen: true,
};

const doubt = (change: Partial<typeof REACHED>) => addressDoubts({ ...REACHED, ...change });

void test("an address a page of the chosen job led to, with the employer's name, has no doubt", () => {
  assert.deepEqual(addressDoubts(REACHED), []);
});

void test("each fact that speaks against an address is a reason of its own", () => {
  assert.deepEqual(doubt({ linked: false }), ["notLinked"]);
  assert.deepEqual(doubt({ address: "https://careers.other.example/7" }), ["noName"]);
  assert.deepEqual(doubt({ company: "" }), ["noEmployer"]);
  assert.deepEqual(doubt({ chosen: false }), ["found"]);
  assert.deepEqual(doubt({ again: true }), ["takenBack"]);
  assert.deepEqual(doubt({ again: true, chosen: false, linked: false, company: "Osprey" }), [
    "takenBack",
    "found",
    "notLinked",
    "noName",
  ]);
});

void test("a card that does not say how the agent came to its address is no reached one", () => {
  const { linked: _unknown, ...older } = REACHED;
  assert.deepEqual(addressDoubts(older), ["notKnown"]);
});

void test("the employer's name counts wherever the host or the path has it", () => {
  assert.equal(namesEmployer("Kestrel Labs GmbH", "https://kestrellabs.example/jobs"), true);
  assert.equal(namesEmployer("The Kestrel Group", "https://careers.kestrel.example"), true);
  assert.equal(namesEmployer("Café Zürich", "https://jobs.example/cafe-zurich/12"), true);
  assert.equal(namesEmployer("Kestrel", "https://jobs.example/kestrel"), true);
  assert.equal(namesEmployer("Acme Corp", "https://acmecorp.example"), true);
});

void test("a short name counts only as a whole part, and the search part of an address never", () => {
  assert.equal(namesEmployer("Blue Harbor", "https://blueocean.example/7"), false);
  assert.equal(namesEmployer("Blue Harbor", "https://blue.example/7"), true);
  assert.equal(namesEmployer("ABC", "https://abcdef.example"), false);
  assert.equal(namesEmployer("Kestrel", "https://other.example/apply?for=kestrel"), false);
});

void test("a name with no Latin letters can't be compared, which is a fact of its own", () => {
  for (const company of ["شركة النورس", "شركة 24", "株式会社カモメ", "---"]) {
    assert.equal(namesEmployer(company, "https://jobs.example/24"), undefined, company);
    assert.deepEqual(doubt({ company, address: "https://jobs.example/24" }), ["notCompared"]);
  }
  assert.equal(namesEmployer("1024", "https://1024.example/jobs"), true);
});

void test("a common first word alone does not name the employer", () => {
  assert.equal(namesEmployer("National Trust Bank", "https://national.example/7"), false);
  assert.equal(namesEmployer("First American", "https://first.example/7"), false);
  assert.equal(namesEmployer("United Global Digital", "https://united-jobs.example"), false);
  assert.equal(namesEmployer("First American", "https://firstamerican.example/7"), true);
  assert.equal(namesEmployer("General Lanterns", "https://lanterns.example/7"), true);
});
