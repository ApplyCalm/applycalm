// A sign-in or sign-out from Settings takes back the yes to an account's email and plan.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askAgainAfter } from "../../../../src/renderer/settings/providers/use-codex-accounts.ts";
import type { Settings } from "../../../../src/shared/settings.ts";

const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const BASE: Settings = {
  language: "en",
  appearance: "system",
  codexAccounts: [{ id: WORK, name: "Work" }],
};
const SHOWN: Settings = { ...BASE, ownCodex: { showDetails: true } };

/** What ran after a press of each action, with a save that is kept or not. */
async function pressed(settings: Settings, kept: boolean): Promise<readonly string[]> {
  const heard: string[] = [];
  const saveWith = () => {
    heard.push("save");
    return Promise.resolve(kept);
  };
  const actions = askAgainAfter(
    { settings, saveWith },
    {
      onSignIn: (account) => heard.push(`in ${account}`),
      onSignInKey: (account, key) => heard.push(`key ${account} ${key}`),
      onSignOut: (account) => heard.push(`out ${account}`),
    },
  );
  actions.onSignIn(WORK);
  await new Promise(setImmediate);
  actions.onSignInKey(WORK, "made-up");
  await new Promise(setImmediate);
  actions.onSignOut(WORK, []);
  await new Promise(setImmediate);
  return heard;
}

void test("a yes on any page is taken back before a sign-in starts, as its page may share it", async () => {
  assert.deepEqual(await pressed(SHOWN, true), [
    "save",
    `in ${WORK}`,
    "save",
    `key ${WORK} made-up`,
    "save",
    `out ${WORK}`,
  ]);
});

void test("a sign-in waits for a yes that could not be taken back, and a sign-out goes on", async () => {
  assert.deepEqual(await pressed(SHOWN, false), ["save", "save", "save", `out ${WORK}`]);
});

void test("with no yes there is nothing to save first", async () => {
  assert.deepEqual(await pressed(BASE, false), [
    `in ${WORK}`,
    `key ${WORK} made-up`,
    `out ${WORK}`,
  ]);
});
