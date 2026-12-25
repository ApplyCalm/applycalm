import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  inspectPi,
  keysOf,
  piHarness,
  runKeys,
  selectedKey,
  takePiKeys,
} from "../../src/pi/harness.ts";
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

await test("a key typed on Windows takes the computer's place in any spelling", () => {
  const typed = { openai_api_key: "typed" };
  assert.equal(keysOf(env, typed, "win32")["OPENAI_API_KEY"], "typed");
  assert.equal(keysOf(env, typed, "linux")["OPENAI_API_KEY"], "sample");
});

await test("the key follows the provider that counts once arguments are typed", () => {
  const openai = { OPENAI_API_KEY: "sample" };
  const anthropic = { ANTHROPIC_API_KEY: "other" };
  for (const [args, keys] of [
    [[], openai],
    [["--thinking", "high"], openai],
    [["--provider", "anthropic"], anthropic],
    [["--provider=openai", "--provider", "anthropic"], anthropic],
    [["--model", "anthropic/sample"], anthropic],
    [["--provider", "openai", "--model", "anthropic/sample"], openai],
    // Pi looks for a model with no provider among all it knows.
    [["--model", "sample"], { ...openai, ...anthropic }],
    // Another provider's key is the person's own to type, and so is one among the arguments.
    [["--provider", "groq"], {}],
    [["--provider", "mistral", "--api-key", "typed"], {}],
    [["--provider", "mistral"], undefined],
    // After `--` stand words, which name neither a provider nor a model.
    [["--", "--provider", "anthropic"], openai],
    [["--provider", "anthropic", "--", "--model", "openai/sample"], anthropic],
  ] as const)
    assert.deepEqual(runKeys({ args, variables: {} }, "openai", env), keys, args.join(" "));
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
