// How Settings keeps the fallback agent. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Option, Schema } from "effect";
import { withoutAccount } from "../../src/main/codex-accounts.ts";
import { readSettings, settingsKeeper } from "../../src/main/settings-store.ts";
import type { Agent } from "../../src/shared/job.ts";
import { type Settings, SettingsChangeSchema } from "../../src/shared/settings.ts";

const OWN: Agent = { account: null, model: null, effort: null, serviceTier: null };
const CLAUDE: Agent = { ...OWN, cli: "claude", model: "claude/opus", effort: "high" };

void test("the fallback agent is saved, stays through another change, and goes when there is none", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-fallback-"));
  try {
    const file = join(folder, "settings.json");
    const keeper = settingsKeeper(file, { language: "en", appearance: "system" });
    await keeper.change({ fallback: CLAUDE });
    await keeper.change({ appearance: "dark" });
    assert.deepEqual((await readSettings(file, ["en"])).settings.fallback, CLAUDE);
    assert.equal("fallback" in (await keeper.change({ fallback: null })), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("a fallback agent of two providers, or with a model that is not its own, is refused", () => {
  const given = Schema.decodeUnknownOption(SettingsChangeSchema);
  const takes = (part: object) => Option.isSome(given({ fallback: { ...OWN, ...part } }));
  assert.equal(takes({}), true);
  assert.equal(takes({ pi: true, model: "openai/sample" }), true);
  assert.equal(takes({ pi: true, cli: "claude", model: "claude/opus" }), false);
  assert.equal(takes({ cli: "claude", model: "grok/sample" }), false);
  assert.equal(takes({ cli: "claude" }), false);
  assert.equal(takes({ openCode: true, model: "unknown/sample" }), false);
});

void test("a fallback agent on a removed account goes with it, and one on another stays", () => {
  const id = "codex-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
  const settings: Settings = {
    language: "en",
    appearance: "system",
    codexAccounts: [{ id, name: "Work" }],
  };
  const left = (fallback: Agent) => withoutAccount({ ...settings, fallback }, id).fallback;
  assert.equal(left({ ...OWN, account: id }), undefined);
  assert.deepEqual(left(OWN), OWN);
});
