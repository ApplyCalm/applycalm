import assert from "node:assert/strict";
import { test } from "node:test";
import {
  failedInRoute,
  providerInRoute,
} from "../../../../src/renderer/settings/providers/provider-route.ts";

void test("an address names the provider after settings, and Codex when it names none", () => {
  assert.deepEqual(providerInRoute("settings"), { id: "codex", rest: [] });
  assert.deepEqual(providerInRoute("settings/claude"), { id: "claude", rest: [] });
  assert.deepEqual(providerInRoute("preview/settings/opencode/installing"), {
    id: "opencode",
    rest: ["installing"],
  });
  assert.deepEqual(providerInRoute("preview/first/settings"), { id: "codex", rest: [] });
});

void test("an address that names no provider ApplyCalm lists shows Codex", () => {
  assert.deepEqual(providerInRoute("settings/not-a-provider"), { id: "codex", rest: [] });
});

void test("an address names the agent that failed after settings and others", () => {
  assert.equal(failedInRoute("settings/others/codex"), "codex");
  assert.equal(failedInRoute("preview/settings/others/claude"), "claude");
  assert.equal(failedInRoute("settings/others/not-a-provider"), undefined);
  assert.equal(failedInRoute("settings/codex"), undefined);
  assert.equal(failedInRoute("settings"), undefined);
});
