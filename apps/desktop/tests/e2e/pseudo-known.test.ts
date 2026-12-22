import assert from "node:assert/strict";
import { test } from "node:test";
import { knownBreak } from "./pseudo-known.ts";

void test("a known break is known on its own screens alone", () => {
  const heading = 'Runs out: h4 "Status and a~"';
  assert.notEqual(knownBreak("settings/codex/sign-in-page", heading), undefined);
  assert.equal(knownBreak("settings/general", heading), undefined);
  const row = 'Runs out: h3 "Appearance and a few~"';
  assert.notEqual(knownBreak("settings/general", row), undefined);
  assert.equal(knownBreak("profile/contact", row), undefined);
  const sidebar = 'Cut below: a "Saved answers and a few mor~"';
  assert.notEqual(knownBreak("profile/contact", sidebar), undefined);
});
