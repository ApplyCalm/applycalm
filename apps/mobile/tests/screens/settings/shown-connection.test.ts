import assert from "node:assert/strict";
import { test } from "node:test";
import { shownConnection } from "../../../src/screens/settings/shown-connection.ts";

void test("a press shows that the phone connects, also where the computer refuses at once", () => {
  assert.equal(shownConnection("away", true), "calling");
  assert.equal(shownConnection("calling", true), "calling");
  assert.equal(shownConnection("away", false), "away");
});

void test("a press hides nothing else that became of the connection", () => {
  assert.equal(shownConnection("open", true), "open");
  assert.equal(shownConnection("updateComputer", true), "updateComputer");
});
