// Which options of a question the person's kept answer names, as they come back to its card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickedIn } from "../../../src/renderer/workspace/approval-draft.ts";

const CITIES = ["Dubai", "Abu Dhabi", "Cairo, Egypt"];

void test("a longer label that includes a comma restores only the choices the person made", () => {
  const options = ["New York", "New York, NY", "Remote"];
  assert.deepEqual(pickedIn("New York, NY", options), ["New York, NY"]);
  assert.deepEqual(pickedIn("New York, NY, Remote", options), ["New York, NY", "Remote"]);
  assert.deepEqual(pickedIn("New York, New York, NY", options), options.slice(0, 2));
});

void test("an answer that two sets of picks make names none, as the card shows its words", () => {
  const options = ["Sales", "Marketing", "Sales, Marketing"];
  assert.deepEqual(pickedIn("Sales, Marketing", options), []);
  assert.deepEqual(pickedIn("Marketing", options), ["Marketing"]);
  // Without a field for words, one set shows. Both send the same.
  assert.equal(pickedIn("Sales, Marketing", options, false).join(", "), "Sales, Marketing");
  assert.deepEqual(pickedIn("Sales, remote only", options, false), []);
});

void test("an answer of picks alone names them, also one with a comma of its own", () => {
  assert.deepEqual(pickedIn("", CITIES), []);
  assert.deepEqual(pickedIn("Abu Dhabi", CITIES), ["Abu Dhabi"]);
  assert.deepEqual(pickedIn("Dubai, Cairo, Egypt", CITIES), ["Dubai", "Cairo, Egypt"]);
});

void test("an answer in the person's own words names none, so the card shows the words it sends", () => {
  assert.deepEqual(pickedIn("Dubai, remote only", CITIES), []);
  assert.deepEqual(pickedIn("Abu Dhabi, Dubai", CITIES), []);
});
