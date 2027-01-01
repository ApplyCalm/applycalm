// What the page says to check while the other computer can't be reached, by the ways this one has to
// it, in both languages.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import { awayHelp, needsUpdateHere } from "../../../src/renderer/other/away-words.ts";
import type { PairedComputer } from "../../../src/shared/other-computer.ts";

const AWAY = { connection: "away" } as const;
type Server = NonNullable<PairedComputer["server"]>;

for (const [language, app, update] of [
  ["en", en, "update ApplyCalm on this computer"],
  ["ar", ar, "حدّث ApplyCalm على هذا الحاسوب"],
] as const) {
  const i18n = createInstance();
  await i18n.init({ lng: language, resources: { [language]: { translation: app } } });
  const choice = app.settings.phones.away;
  const said = (server?: Server) => awayHelp(i18n.t, server === undefined ? {} : { server });

  void test(`in ${language}, a build that knows no server names Tailscale and no switch`, () => {
    assert.match(said(), /Tailscale/u);
    assert.ok(!said().includes(choice), said());
  });

  void test(`in ${language}, a computer with or without a key is told of the switch there`, () => {
    for (const server of ["ready", "notYet"] as const) {
      const words = said(server);
      assert.ok(words.includes(choice), words);
      assert.ok(words.includes(app.settings.phones.title), words);
      assert.ok(!words.includes(update), words);
    }
    assert.ok(!said("ready").includes("Tailscale"), "It has a way from other networks");
  });

  void test(`in ${language}, one that is too old for the server is told to update`, () => {
    assert.ok(said("tooOld").includes(update), said("tooOld"));
  });
}

void test("the way to the updates is there where this ApplyCalm is the one that is too old", () => {
  assert.equal(needsUpdateHere({ connection: "updatePhone" }), true);
  assert.equal(needsUpdateHere({ ...AWAY, server: "tooOld" }), true);
  assert.equal(needsUpdateHere({ ...AWAY, server: "ready" }), false);
  assert.equal(needsUpdateHere({ connection: "updateComputer", server: "tooOld" }), false);
  assert.equal(needsUpdateHere({ connection: "open", server: "tooOld" }), false);
});
