import assert from "node:assert/strict";
import { test } from "node:test";
import { knownBreak } from "./pseudo-known.ts";

void test("a known break is known on its own screens alone", () => {
  const button = 'Cut below: button "Save certification and a few more words~"';
  assert.notEqual(knownBreak("profile/certification", button), undefined);
  assert.equal(knownBreak("settings/general", button), undefined);
  const fold = 'Cut below: button "10:42 AMYou stopped after a minute"';
  assert.notEqual(knownBreak("workspace/kestrel", fold), undefined);
  assert.equal(knownBreak("profile/contact", fold), undefined);
  const sidebar = 'Cut at its start: span "Saffron Pay"';
  assert.notEqual(knownBreak("profile/contact", sidebar), undefined);
});
