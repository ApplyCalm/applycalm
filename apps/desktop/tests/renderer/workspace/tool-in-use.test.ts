import assert from "node:assert/strict";
import { test } from "node:test";
import type { CliCatalog } from "../../../src/shared/settings.ts";
import { toolInUse } from "../../../src/renderer/workspace/tool-in-use.ts";

const own = { account: null, effort: null, serviceTier: null };
const opus = { id: "claude/opus", name: "Opus", reasoningEfforts: ["low", "high"] };
const sample = { id: "openai/sample", name: "Sample", reasoningEfforts: ["low"] };
const cliWith = (view: CliCatalog | "loading") => ({ viewOf: () => view });
const listing = cliWith({ state: "models", models: [opus] });
const direct = {
  pi: [{ ...sample, name: "Pi's Sample" }],
  piStatus: undefined,
  openCode: [sample],
  openCodeStatus: "loading",
} as const;

void test("Codex has no tool to ask here, as its catalog tells its levels", () => {
  assert.equal(toolInUse({ ...own, model: null }, listing, direct), undefined);
});

void test("a command line tool's model brings the levels its own list gives", () => {
  const agent = { ...own, cli: "claude" as const, model: "claude/opus" };
  const tool = { provider: "claude", source: { cli: "claude" } };
  assert.deepEqual(toolInUse(agent, listing, direct), { ...tool, model: opus, status: undefined });
  assert.deepEqual(toolInUse(agent, cliWith("loading"), direct), {
    ...tool,
    model: undefined,
    status: "loading",
  });
});

void test("OpenCode's model is looked for in OpenCode's list, and Pi's in Pi's", () => {
  assert.deepEqual(toolInUse({ ...own, openCode: true, model: sample.id }, listing, direct), {
    provider: "opencode",
    source: { openCode: true },
    model: sample,
    status: "loading",
  });
  const failed = { ...direct, openCodeStatus: "failed" } as const;
  const gone = toolInUse({ ...own, openCode: true, model: sample.id }, listing, failed);
  assert.equal(gone?.model, undefined, "a list that failed since offers no level");
  const pi = toolInUse({ ...own, pi: true, model: sample.id }, listing, direct);
  assert.equal(pi?.model?.name, "Pi's Sample");
  assert.deepEqual(pi?.source, { pi: true });
});
