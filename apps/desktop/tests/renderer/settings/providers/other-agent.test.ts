import assert from "node:assert/strict";
import { test } from "node:test";
import { otherReady } from "../../../../src/renderer/settings/providers/other-agent.ts";
import type { ProviderRow } from "../../../../src/renderer/settings/providers/provider-rows.ts";

const row = (id: ProviderRow["id"], status: ProviderRow["status"]): ProviderRow => ({
  id,
  status,
  version: "",
});
const work: ProviderRow = {
  ...row("codex", "ready"),
  account: { id: "codex-1", name: "Work" },
};

void test("the first ready agent that did not fail opens, with an added Codex account by its id", () => {
  const rows = [row("codex", "ready"), work, row("claude", "missing"), row("grok", "found")];
  assert.equal(otherReady(rows, "codex"), "grok");
  assert.equal(otherReady(rows, "claude"), "codex");
  assert.equal(otherReady([row("codex", "signedOut"), work], "claude"), "codex/codex-1");
});

void test("no agent opens while an earlier one is still checked, or when none is known to be ready", () => {
  const failed = row("codex", "folderUnusable");
  assert.equal(
    otherReady([failed, row("claude", "checking"), row("grok", "found")], "codex"),
    undefined,
  );
  // ApplyCalm finds OpenCode and Pi without knowing whether they hold a key.
  const unknown = [row("opencode", "found"), row("pi", "found"), row("claude", "error")];
  assert.equal(otherReady([failed, ...unknown], "codex"), undefined);
});

void test("an added setup of another provider that is ready opens on its own page", () => {
  const added = { ...row("claude", "ready"), account: { id: "claude-1", name: "Work" } };
  assert.equal(otherReady([row("claude", "signedOut"), added], "codex"), "claude/claude-1");
});
