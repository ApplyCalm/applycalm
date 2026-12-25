// A model picked on the page of an added account makes that account the one Settings runs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentChoices } from "../../../../src/renderer/settings/providers/agent-choices.ts";
import type { Settings, SettingsChange } from "../../../../src/shared/settings.ts";

const WORK = "claude-00000000-0000-4000-8000-000000000001";
const settings: Settings = { language: "en", appearance: "system" };

void test("each choice names the page's account, and the provider's own page names none", () => {
  const changes: SettingsChange[] = [];
  const state = { settings, choose: (change: SettingsChange) => changes.push(change) };
  const work = agentChoices(state, WORK);
  work.onCli("claude/opus", "high");
  work.onPi("openai/sample");
  work.onOpenCode({ source: "direct", model: "openai/sample" });
  agentChoices(state, undefined).onCli("claude/opus");
  assert.deepEqual(changes, [
    { cliModel: "claude/opus", cliEffort: "high", agentSetup: WORK },
    { piModel: "openai/sample", agentSetup: WORK },
    { openCode: { source: "direct", model: "openai/sample" }, agentSetup: WORK },
    { cliModel: "claude/opus" },
  ]);
});
