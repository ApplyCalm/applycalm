import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectPi, piHarness, selectedKey, takePiKeys } from "../../src/pi/harness.ts";
import { plantPi } from "./installation.ts";

const env = {
  OPENAI_API_KEY: "sample",
  ANTHROPIC_API_KEY: "other",
  MISTRAL_API_KEY: "",
  OTHER: "unused",
};
await test("Pi gets only configured provider keys from the launch environment", () => {
  assert.deepEqual(takePiKeys({ ...env }), {
    OPENAI_API_KEY: "sample",
    ANTHROPIC_API_KEY: "other",
  });
});

await test("workers started after Pi setup inherit none of the reserved keys", () => {
  const launch = { ...env, Path: "sample-bin", OpenAI_Api_Key: "mixed" };
  const keys = takePiKeys(launch, "win32");
  assert.deepEqual(launch, { OTHER: "unused", Path: "sample-bin" });
  assert.equal(keys["ANTHROPIC_API_KEY"], "other");
});

await test("Windows Pi keys keep working when the launch environment uses mixed case", () => {
  const keys = takePiKeys({ OpenAI_Api_Key: "sample", anthropic_api_key: "other" }, "win32");
  assert.deepEqual(selectedKey("openai", keys), { OPENAI_API_KEY: "sample" });
  assert.deepEqual(selectedKey("anthropic", keys), { ANTHROPIC_API_KEY: "other" });
});

await test("only the selected provider key can reach a Pi run", () => {
  assert.deepEqual(selectedKey("openai", env), { OPENAI_API_KEY: "sample" });
  assert.deepEqual(selectedKey("anthropic", env), { ANTHROPIC_API_KEY: "other" });
  assert.equal(selectedKey("mistral", env), undefined);
  assert.equal(selectedKey("other", env), undefined);
});

await test("Pi refuses search, unsupported models and missing keys before starting", async () => {
  const setup = { program: "missing", path: "" };
  const turn = { cwd: "missing", prompt: "", compactPrompt: "", task: "Sample" };
  const search = piHarness(setup, env, "openai/sample").runSearch({
    ...turn,
    found: async () => undefined,
  });
  const denied = await Effect.runPromise(Effect.result(search));
  assert.ok(Result.isFailure(denied));
  assert.equal(denied.failure.step, "link");
  const server = {
    url: "http://127.0.0.1:1234/mcp",
    authorization: "Bearer synthetic",
    toolTimeoutSec: 60,
  };
  for (const [id, reason] of [
    ["other/sample", "selection"],
    ["openai/-option", "selection"],
    ["mistral/sample", "sign-in"],
  ] as const) {
    const result = await Effect.runPromise(
      Effect.result(piHarness(setup, env, id).runTurn({ ...turn, server })),
    );
    assert.ok(Result.isFailure(result));
    assert.equal(result.failure.step, reason);
  }
});

await test("Pi catalog returns the reasoning choices of configured providers", async () => {
  const folder = await mkdtemp(join(tmpdir(), "pi-model-options-"));
  try {
    const program = plantPi(join(folder, "bin"));
    const models = await Effect.runPromise(
      inspectPi({ program, path: join(folder, "bin") }, env, folder),
    );
    assert.deepEqual(models, [
      {
        id: "openai/sample",
        name: "openai / Scripted",
        reasoningEfforts: ["off", "low", "medium", "high", "xhigh"],
      },
    ]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
