// The tools the agent picker lists in its first frame after a restart.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastFound } from "../../../../src/renderer/settings/providers/cli-models.ts";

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
