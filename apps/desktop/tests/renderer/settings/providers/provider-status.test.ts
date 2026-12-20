import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderOverview } from "../../../../src/shared/providers.ts";
import type { CodexOverview } from "../../../../src/shared/settings-info.ts";
import {
  codexStatus,
  providerStatus,
} from "../../../../src/renderer/settings/providers/provider-status.ts";

const NOT_FOUND: ProviderOverview = {
  id: "codex",
  state: "missing",
  version: "",
  binaryPath: null,
  foundIn: null,
  desktopApp: false,
  installable: true,
};

void test("a provider shows checking, then what the check found, or no answer when it failed", () => {
  assert.equal(providerStatus(NOT_FOUND, "checking"), "checking");
  assert.equal(providerStatus(NOT_FOUND, "answered"), "missing");
  assert.equal(providerStatus(NOT_FOUND, "failed"), "error");
});

void test("Codex shows no answer when its own check failed", () => {
  assert.equal(codexStatus("loading"), "checking");
  assert.equal(codexStatus("failed"), "error");
});

// Codex was never asked, so the row says the folder changed, not that Codex does not answer.
void test("an account whose named home changed says so in its row", () => {
  const changed: CodexOverview = {
    state: "homeChanged",
    binaryPath: null,
    configuredPath: null,
    version: "",
    signedIn: false,
    accountKind: null,
    selectedModel: null,
    activeModel: null,
    ownModel: null,
    configuredEffort: null,
    configuredServiceTier: null,
    models: [],
    checkedAt: "2026-12-11T09:00:00.000Z",
    missingFiles: false,
  };
  assert.equal(codexStatus(changed), "homeChanged");
});

// Codex says signed out, but Sign in would fail to save over a file the person can't change.
void test("a signed-out Codex whose sign-in file is locked names the file in its row", () => {
  const locked: CodexOverview = {
    state: "signedOut",
    binaryPath: "/opt/codex",
    configuredPath: null,
    version: "0.80.0",
    signedIn: false,
    accountKind: null,
    selectedModel: null,
    activeModel: null,
    ownModel: null,
    configuredEffort: null,
    configuredServiceTier: null,
    models: [],
    checkedAt: "2026-12-20T09:00:00.000Z",
    missingFiles: false,
    signInFileLocked: true,
  };
  assert.equal(codexStatus(locked), "signInLocked");
  const { signInFileLocked: _locked, ...open } = locked;
  assert.equal(codexStatus(open), "signedOut");
});
