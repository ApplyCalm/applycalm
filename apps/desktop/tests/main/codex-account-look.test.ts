// What a person chooses for one Codex account: its colour, and whether its email and plan show.
import assert from "node:assert/strict";
import { test } from "node:test";
import { colourAccount, showAccountDetails } from "../../src/main/codex-accounts.ts";
import { colourOf, parseSettings, type Settings, showsDetails } from "../../src/shared/settings.ts";

const ID = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const BASE: Settings = {
  language: "en",
  appearance: "system",
  codexAccounts: [{ id: ID, name: "Work" }],
};

void test("each account and the person's own Codex keep a colour and a yes to details of their own", () => {
  const work = showAccountDetails(colourAccount(BASE, { account: ID, colour: "teal" }), {
    account: ID,
    show: true,
  });
  assert.equal(colourOf(work.codexAccounts?.[0]), "teal");
  assert.ok(showsDetails(work, ID));
  assert.equal(showsDetails(work, null), false);
  assert.equal(work.ownCodex, undefined);

  const both = colourAccount(work, { account: null, colour: "red" });
  assert.deepEqual(both.ownCodex, { colour: "red" });
  const hidden = showAccountDetails(both, { account: ID, show: false });
  assert.deepEqual(hidden.codexAccounts, [{ id: ID, name: "Work", colour: "teal" }]);
  const plain = colourAccount(colourAccount(hidden, { account: ID, colour: null }), {
    account: null,
    colour: null,
  });
  assert.deepEqual(plain, BASE);
  assert.throws(() => colourAccount(BASE, { account: "codex-gone", colour: "red" }));
});

void test("a colour a newer build saved keeps the settings readable, and shows as none", () => {
  const own = parseSettings({ ...BASE, ownCodex: { colour: "ultraviolet" } });
  assert.deepEqual(own.ownCodex, { colour: "ultraviolet" });
  assert.equal(colourOf(own.ownCodex), undefined);
  assert.throws(() => parseSettings({ ...BASE, ownCodex: { colour: "url(x)" } }));
});
