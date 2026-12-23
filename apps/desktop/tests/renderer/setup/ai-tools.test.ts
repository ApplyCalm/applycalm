import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderOverview } from "../../../src/shared/providers.ts";
import {
  type AiTool,
  chosenAgent,
  cliChoice,
  codexInUse,
  cliState,
  codexState,
  toolsHere,
} from "../../../src/renderer/setup/ai-tools.ts";
import { routeOf, stepAfter, stepIn } from "../../../src/renderer/setup/steps.ts";

const provider = (id: AiTool, state: ProviderOverview["state"]): ProviderOverview => ({
  id,
  state,
  version: "",
  binaryPath: null,
  foundIn: null,
  desktopApp: false,
  installable: true,
});
const read = {
  checkedAt: "2026-12-22T10:00:00.000Z",
  providers: [
    provider("claude", "found"),
    provider("antigravity", "missing"),
    provider("grok", "error"),
    provider("kiro", "missing"),
  ],
};
const models = { state: "models", models: [{ id: "claude/opus", name: "Opus" }] } as const;

void test("the programs on this computer wait for every check, and keep one that is broken", () => {
  assert.equal(
    toolsHere(() => read, "loading"),
    undefined,
  );
  assert.equal(
    toolsHere((tool) => (tool === "kiro" ? "checking" : read), "failed"),
    undefined,
  );
  assert.deepEqual(
    toolsHere(() => read, "failed"),
    ["codex", "claude", "grok"],
  );
});

void test("a program is ready only once it lists a model for the account", () => {
  assert.equal(codexState("loading"), "checking");
  assert.equal(codexState("failed"), "error");
  assert.equal(cliState("checking", "claude", models), "checking");
  assert.equal(cliState(read, "claude", "loading"), "checking");
  assert.equal(cliState(read, "claude", models), "ready");
  assert.equal(cliState(read, "claude", { state: "models", models: [] }), "error");
  assert.equal(cliState(read, "claude", { state: "signedOut", models: [] }), "signedOut");
  assert.equal(cliState(read, "claude", { state: "failed", models: [] }), "error");
  assert.equal(cliState(read, "antigravity", "loading"), "missing");
});

void test("the agent the person chose before is known, and Codex alone counts as no choice", () => {
  const settings = { language: "en", appearance: "light" } as const;
  assert.equal(chosenAgent(settings), undefined);
  assert.equal(chosenAgent({ ...settings, cliModel: "claude/opus" }), "claude");
  assert.equal(chosenAgent({ ...settings, piModel: "openai/sample" }), "pi");
});

void test("Codex's card is about the account applications use, and one that was removed is none", () => {
  const work = { id: "codex-1a2b3c4d", name: "Work" };
  const own = "failed" as const;
  const at = (inUse: string | null, views = {}) =>
    codexInUse({ codex: own, accounts: { list: [work], inUse, views, holder: null } });
  assert.deepEqual(at(null), { account: undefined, view: own });
  assert.deepEqual(at(work.id), { account: work, view: "loading" });
  assert.deepEqual(at(work.id, { [work.id]: "failed" }), { account: work, view: "failed" });
  assert.deepEqual(at("codex-9f8e7d6c"), { account: undefined, view: own });
});

void test("each step has its own address, and an unknown one shows the first", () => {
  assert.equal(stepIn("setup"), "welcome");
  assert.equal(stepIn("setup/cvs"), "cvs");
  assert.equal(stepIn("setup/other"), "welcome");
  assert.equal(routeOf("welcome"), "setup");
  assert.equal(routeOf("ai"), "setup/ai");
  assert.equal(stepAfter("ai"), "cvs");
  assert.equal(stepAfter("preferences"), undefined);
});

void test("the set-up keeps the level saved with a tool's model, and none with another model", () => {
  const settings = { language: "en", appearance: "system" } as const;
  const saved = { ...settings, cliModel: "claude/opus", cliEffort: "high" };
  assert.deepEqual(cliChoice(saved, "claude/opus"), {
    cliModel: "claude/opus",
    cliEffort: "high",
  });
  assert.deepEqual(cliChoice(saved, "claude/haiku"), { cliModel: "claude/haiku" });
  assert.deepEqual(cliChoice(settings, "claude/opus"), { cliModel: "claude/opus" });
});
