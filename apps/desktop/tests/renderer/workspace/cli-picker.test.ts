import assert from "node:assert/strict";
import { test } from "node:test";
import { cliChoices } from "../../../src/renderer/workspace/cli-picker.ts";

const agent = { account: null, model: null, effort: null, serviceTier: null };
const props = { agent, accounts: [] };
const viewOf = () => ({
  state: "models" as const,
  models: [
    { id: "claude/default", name: "Default (recommended)", reasoningEfforts: [] },
    { id: "claude/opus", name: "Opus", reasoningEfforts: [] },
  ],
});
const valuesOf = (rows: readonly { readonly value: string }[]) => rows.map(({ value }) => value);

void test("Claude Code's pointer at its own default is no model to pick, unless it is in use or starred", () => {
  const starred = [{ source: "claude", model: "claude/default" }];
  assert.deepEqual(valuesOf(cliChoices("claude", props, { viewOf }, [])), ["claude/opus"]);
  const inUse = { ...props, agent: { ...agent, cli: "claude" as const, model: "claude/default" } };
  for (const rows of [
    cliChoices("claude", inUse, { viewOf }, []),
    cliChoices("claude", props, { viewOf }, starred),
  ])
    assert.deepEqual(valuesOf(rows).toSorted(), ["claude/default", "claude/opus"]);
});
