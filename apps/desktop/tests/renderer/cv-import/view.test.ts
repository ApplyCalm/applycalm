import assert from "node:assert/strict";
import { test } from "node:test";
import { sourceOf } from "../../../src/renderer/cv-import/view.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("an entry found in two files, merged into one, names both", () => {
  assert.deepEqual(sourceOf(["rana-support.pdf", "rana-support.docx"]), { both: true });
});

void test("an entry found in one file names that file", () => {
  assert.deepEqual(sourceOf(["rana-support.pdf"]), { only: "rana-support.pdf" });
});

void test("an entry with no file named says nothing about where it came from", () => {
  assert.equal(sourceOf([]), undefined);
});

void test("switching to OpenCode restores Read my CVs for the files awaiting confirmation", async () => {
  const { forProvider } = await import("../../../src/renderer/cv-import/view.ts");
  const files = [{ id: "1", name: "sample.pdf", state: "read" }] as const;
  const pending = { step: "provider", provider: "https://llm.example", files } as const;
  assert.deepEqual(forProvider(pending, "openai/sample"), { step: "ready", files });
  assert.deepEqual(forProvider(pending, undefined), pending);
});

void test("a Codex question stays only with the account that asked", async () => {
  const { forProvider } = await import("../../../src/renderer/cv-import/view.ts");
  const files = [{ id: "1", name: "sample.pdf", state: "read" }] as const;
  const pending = { step: "provider", provider: "https://llm.example", files } as const;
  assert.deepEqual(forProvider(pending, undefined, "work", "side"), { step: "ready", files });
  assert.deepEqual(forProvider(pending, undefined, "work", undefined), { step: "ready", files });
  assert.equal(forProvider(pending, undefined, "work", "work"), pending);
});

void test("a refusal goes with the agent it was of, once the person picks another", async () => {
  const { afterPick } = await import("../../../src/renderer/cv-import/view.ts");
  const files = [{ id: "1", name: "sample.pdf", state: "read" }] as const;
  const codex = { account: null, model: null, effort: null, serviceTier: null };
  const refused = { step: "refused", reason: "usageLimit", files } as const;
  assert.equal(afterPick(refused, codex, codex), refused);
  for (const other of [
    { ...codex, account: "codex-1" },
    { ...codex, effort: "high" },
    { ...codex, cli: "claude", model: "claude/opus" } as const,
  ])
    assert.deepEqual(afterPick(refused, codex, other), { step: "ready", files });
  const ready = { step: "ready", files } as const;
  assert.equal(afterPick(ready, codex, { ...codex, effort: "high" }), ready);
});

void test("an agent that changed under the page says so, and Read my CVs stays", async () => {
  const { viewOf } = await import("../../../src/renderer/cv-import/live.ts");
  const { afterPick, BEFORE_RUN } = await import("../../../src/renderer/cv-import/view.ts");
  const codex = { account: null, model: null, effort: null, serviceTier: null };
  const view = viewOf({ kind: "agentChanged", now: codex }, []);
  assert.deepEqual(view, { step: "agentChanged", files: [] });
  assert.ok(BEFORE_RUN.has(view.step));
  // The notice stays while the menu shows the agent it named, and goes with a new pick.
  assert.equal(afterPick(view, codex, codex), view);
  assert.deepEqual(afterPick(view, codex, { ...codex, model: "gpt-other" }), {
    step: "ready",
    files: [],
  });
});
