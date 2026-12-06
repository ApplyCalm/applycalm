import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderOverview } from "../../../../src/shared/providers.ts";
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
