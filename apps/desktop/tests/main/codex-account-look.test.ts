// What a person chooses for one Codex account: its colour, and whether its email and plan show.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import {
  colourAccount,
  hideAccountDetails,
  showAccountDetails,
} from "../../src/main/codex-accounts.ts";
import { colourOf } from "../../src/shared/account-look.ts";
import { parseSettings, type Settings, showsDetails } from "../../src/shared/settings.ts";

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

void test("hiding an account's details hides them for each account on the same sign-in", () => {
  const made = "codex-22222222-2222-4222-8222-222222222222";
  const twin = "codex-33333333-3333-4333-8333-333333333333";
  const away = "codex-44444444-4444-4444-8444-444444444444";
  const showDetails = true;
  const settings: Settings = {
    ...BASE,
    ownCodex: { colour: "red", showDetails },
    codexAccounts: [
      { id: ID, name: "Work", home: "/made-up/codex", colour: "teal", showDetails },
      { id: made, name: "Made", showDetails },
      { id: twin, name: "Twin", home: "/made-up/codex", showDetails },
      { id: away, name: "Away", home: "/made-up/other", showDetails },
    ],
  };
  const shown = (after: Settings) =>
    [null, ID, made, twin, away].filter((account) => showsDetails(after, account));
  const hide = (own: string | undefined, account: string | null) =>
    hideAccountDetails(settings, account, { data: "/made-up/data", own });

  assert.deepEqual(shown(hide("/made-up/codex", ID)), [made, away]);
  assert.deepEqual(shown(hide("/made-up/codex", null)), [made, away]);
  assert.deepEqual(shown(hide("/made-up/else", ID)), [null, made, away]);
  assert.deepEqual(shown(hide(join("/made-up/data", "codex-accounts", made, "home"), made)), [
    ID,
    twin,
    away,
  ]);
  // With no default folder to compare, the person's own Codex is on its own.
  assert.deepEqual(shown(hide(undefined, null)), [ID, made, twin, away]);
  assert.equal(colourOf(hide("/made-up/codex", ID).ownCodex), "red");
  assert.throws(() => hide(undefined, "codex-gone"));
  // With no yes to take back the settings stay as they are, so nothing is saved.
  const none = hideAccountDetails(settings, ID, { data: "/made-up/data", own: undefined });
  assert.equal(hideAccountDetails(none, ID, { data: "/made-up/data", own: undefined }), none);
});

void test("a colour a newer build saved keeps the settings readable, and shows as none", () => {
  const own = parseSettings({ ...BASE, ownCodex: { colour: "ultraviolet" } });
  assert.deepEqual(own.ownCodex, { colour: "ultraviolet" });
  assert.equal(colourOf(own.ownCodex), undefined);
  assert.throws(() => parseSettings({ ...BASE, ownCodex: { colour: "url(x)" } }));
});
