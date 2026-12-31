// The tools the agent picker lists in its first frame after a restart.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastFound, signInOf } from "../../../../src/renderer/settings/providers/cli-models.ts";

void test("a tool that lists models is ready, and one that says so is signed out", () => {
  const models = [{ id: "claude/opus", name: "Opus" }];
  assert.deepEqual(signInOf({ state: "models", models }), { said: "ready", asking: false });
  const signedOut = { state: "signedOut", models: [] } as const;
  assert.deepEqual(signInOf(signedOut), { said: "signedOut", asking: false });
  assert.deepEqual(signInOf("loading"), { asking: true });
  // Neither a list without models nor a failed check says whether the person is signed in.
  assert.deepEqual(signInOf({ state: "models", models: [] }), { asking: false });
  assert.deepEqual(signInOf({ state: "failed", models: [] }), { asking: false });
});

void test("a tool only the picker ever read is in the picker's first frame", () => {
  const models = [{ id: "one", name: "One" }];
  assert.deepEqual(
    lastFound([
      { kind: "cli", provider: "antigravity", catalog: { state: "models", models } },
      { kind: "cli", provider: "grok", catalog: { state: "missing", models: [] } },
    ]),
    ["antigravity"],
  );
});

void test("a tool whose set file is not there is in no first frame", () => {
  const checkedAt = "2026-12-25T08:00:00.000Z";
  const gone = {
    id: "claude",
    state: "missing",
    version: "",
    binaryPath: "/made/up/moved/claude",
    foundIn: "configured",
    desktopApp: false,
    installable: true,
  } as const;
  assert.deepEqual(lastFound([{ kind: "tool", checkedAt, overview: gone }]), []);
});
