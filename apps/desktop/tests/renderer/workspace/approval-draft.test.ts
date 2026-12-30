// Which options of a question the person's kept answer names, as they come back to its card.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickedIn } from "../../../src/renderer/workspace/approval-draft.ts";

const CITIES = ["Dubai", "Abu Dhabi", "Cairo, Egypt"];

void test("an answer of picks alone names them, also one with a comma of its own", () => {
  assert.deepEqual(pickedIn("", CITIES), []);
  assert.deepEqual(pickedIn("Abu Dhabi", CITIES), ["Abu Dhabi"]);
  assert.deepEqual(pickedIn("Dubai, Cairo, Egypt", CITIES), ["Dubai", "Cairo, Egypt"]);
});

void test("an answer in the person's own words names none, so the card shows the words it sends", () => {
  assert.deepEqual(pickedIn("Dubai, remote only", CITIES), []);
  assert.deepEqual(pickedIn("Abu Dhabi, Dubai", CITIES), []);
});
