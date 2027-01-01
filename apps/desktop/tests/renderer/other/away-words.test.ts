// Which texts tell the person what to check while the other computer can't be reached, by the ways
// this one has to it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { awayHelp, lineHelp, needsUpdateHere } from "../../../src/renderer/other/away-words.ts";

const AWAY = { connection: "away" } as const;
const NAME = "\u2068Studio computer\u2069";

for (const [language, app] of [
  ["en", en],
  ["ar", ar],
] as const)
  void test(`in ${language}, each standing with the server has texts of its own`, async () => {
    const i18n = createInstance();
    const interpolation = { escapeValue: false };
    const resources = { [language]: { translation: app } };
    await i18n.init({ lng: language, resources, interpolation });
    const named = (words: string) => words.replaceAll("{{computer}}", NAME);
    const { other } = app;
    assert.deepEqual(awayHelp(i18n.t, {}, NAME), [other.awayHelp]);
    assert.deepEqual(
      awayHelp(i18n.t, { server: "ready" }, NAME),
      [other.awayHelpServer, other.awayHelpServerFar].map(named),
    );
    assert.deepEqual(awayHelp(i18n.t, { server: "notYet" }, NAME), [named(other.awayHelpNotYet)]);
    assert.deepEqual(awayHelp(i18n.t, { server: "tooOld" }, NAME), [other.awayHelpOld]);
  });

void test("the way to the updates is there where this ApplyCalm is the one that is too old", () => {
  assert.equal(needsUpdateHere({ connection: "updatePhone" }), true);
  assert.equal(needsUpdateHere({ ...AWAY, server: "tooOld" }), true);
  assert.equal(needsUpdateHere({ ...AWAY, server: "ready" }), false);
  assert.equal(needsUpdateHere({ connection: "updateComputer", server: "tooOld" }), false);
  assert.equal(needsUpdateHere({ connection: "open", server: "tooOld" }), false);
});

void test("the line over a page says what became of a press, and why an update helps too", () => {
  const check = ["Update it"];
  assert.deepEqual(lineHelp({ ...AWAY, server: "ready" }, check, undefined), check);
  assert.deepEqual(lineHelp({ ...AWAY, server: "ready" }, check, "Press again"), ["Press again"]);
  assert.deepEqual(lineHelp({ ...AWAY, server: "tooOld" }, check, "Press again"), [
    "Press again",
    "Update it",
  ]);
});
