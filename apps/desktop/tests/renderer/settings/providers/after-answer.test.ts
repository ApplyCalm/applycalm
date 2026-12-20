import assert from "node:assert/strict";
import { test } from "node:test";
import { followUp } from "../../../../src/renderer/settings/providers/after-answer.ts";
import type { CodexOverview } from "../../../../src/shared/settings-info.ts";

const WORK = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const SIDE = "codex-33333333-1111-4111-8111-111111111111";
const OWN = "codex-22222222-2222-4222-8222-222222222222";
const SHARED = "/made-up/shared";

function overview(change: Partial<CodexOverview>): CodexOverview {
  return {
    state: "ready",
    binaryPath: "/opt/codex",
    configuredPath: null,
    version: "0.174.0",
    signedIn: true,
    accountKind: "apiKey",
    selectedModel: null,
    activeModel: null,
    ownModel: null,
    configuredEffort: null,
    configuredServiceTier: null,
    models: [],
    checkedAt: "2026-12-20T09:00:00.000Z",
    missingFiles: false,
    ...change,
  };
}

const named = [
  { id: WORK, name: "Work", home: SHARED },
  { id: SIDE, name: "Side", home: SHARED },
  { id: OWN, name: "Personal" },
];
const made = [{ id: OWN, name: "Personal" }];

void test("a named home's answer checks the default Codex and the accounts sharing the home", () => {
  assert.deepEqual(followUp(WORK, overview({}), named, null), {
    providers: false,
    codex: true,
    all: false,
    accounts: [SIDE],
  });
});

void test("an unconfirmed answer checks the default Codex and every account", () => {
  const next = followUp(WORK, "failed", named, null);
  assert.equal(next.codex, true);
  assert.equal(next.all, true);
});

void test("a made account that holds no default folder checks nothing more", () => {
  assert.deepEqual(followUp(OWN, overview({}), named, null), {
    providers: false,
    codex: false,
    all: false,
    accounts: [],
  });
});

void test("the made account holding the default folder checks the default Codex", () => {
  assert.equal(followUp(OWN, overview({}), made, OWN).codex, true);
});

void test("a made account checks the default Codex while Settings can't yet say what holds it", () => {
  const view = overview({ defaultAliases: [OWN] });
  assert.equal(followUp(OWN, view, made, undefined).codex, true);
  // A default folder that changed or can't be read names no account that shares it.
  assert.equal(followUp(OWN, overview({}), made, undefined).codex, true);
});

void test("a made account whose folder isn't the default leaves the accounts that share it", () => {
  const view = overview({ defaultAliases: [WORK, SIDE] });
  assert.deepEqual(followUp(OWN, view, named, undefined).accounts, []);
});

void test("the default's answer checks every account unless none can share its folder", () => {
  assert.equal(followUp(null, overview({}), named, null).all, true);
  assert.equal(followUp(null, overview({}), made, null).all, false);
  assert.equal(followUp(null, overview({}), made, undefined).all, true);
});

void test("a Codex found gone checks where each program is, the default and every other account", () => {
  const gone = overview({ state: "missing", binaryPath: null, signedIn: false, accountKind: null });
  assert.deepEqual(followUp(OWN, gone, named, null), {
    providers: true,
    codex: true,
    all: false,
    accounts: [WORK, SIDE],
  });
  assert.deepEqual(followUp(null, gone, named, null).accounts, [WORK, SIDE, OWN]);
});
