// A sign-in or sign-out from Settings takes back the yes to an account's email and plan, and the
// page keeps neither once they are hidden.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askAgainAfter,
  withoutHidden,
} from "../../../../src/renderer/settings/providers/use-codex-accounts.ts";
import type { Settings } from "../../../../src/shared/settings.ts";
import type { CodexOverview } from "../../../../src/shared/settings-info.ts";

const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const HIDDEN: Settings = {
  language: "en",
  appearance: "system",
  codexAccounts: [{ id: WORK, name: "Work" }],
};
const SHOWN: Settings = { ...HIDDEN, ownCodex: { showDetails: true } };

/** What ran after a press of each action, with a save that is kept or not. */
async function pressed(kept: boolean, settings = SHOWN): Promise<readonly string[]> {
  const heard: string[] = [];
  const saveWith = async () => {
    await Promise.resolve();
    heard.push("save");
    return kept;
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

void test("the main process is asked to take back the yes before each sign-in and sign-out", async () => {
  assert.deepEqual(await pressed(true), [
    "save",
    `in ${WORK}`,
    "save",
    `key ${WORK} made-up`,
    "save",
    `out ${WORK}`,
  ]);
});

void test("with no yes on the page a press acts at once, and one still being saved is taken back", async () => {
  const each = [`in ${WORK}`, `key ${WORK} made-up`, `out ${WORK}`];
  assert.deepEqual(
    await pressed(true, HIDDEN),
    each.flatMap((press) => [press, "save"]),
  );
});

void test("a sign-in waits for a yes that could not be taken back, and a sign-out goes on", async () => {
  assert.deepEqual(await pressed(false), ["save", "save", "save", `out ${WORK}`]);
});

void test("the page keeps an email and plan only while the person shows them", () => {
  const checked: CodexOverview = {
    state: "ready",
    checkedAt: "2026-12-23T08:00:00.000Z",
    missingFiles: false,
    binaryPath: "/made-up/codex",
    configuredPath: null,
    version: "0.174.0",
    signedIn: true,
    accountKind: "chatgpt",
    models: [],
    selectedModel: null,
    activeModel: null,
    ownModel: null,
    configuredEffort: null,
    configuredServiceTier: null,
  };
  const shown = { ...checked, details: { email: "rana@example.com", plan: "plus" } } as const;
  assert.equal(withoutHidden(shown, { showDetails: true }), shown);
  for (const look of [undefined, {}]) assert.deepEqual(withoutHidden(shown, look), checked);
  // A check that holds neither stays the same one, so the page draws nothing again.
  assert.equal(withoutHidden(checked, undefined), checked);
  assert.equal(withoutHidden("loading", undefined), "loading");
});
