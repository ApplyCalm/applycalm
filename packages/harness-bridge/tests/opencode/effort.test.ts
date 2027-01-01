// The reasoning level OpenCode lists for a direct model, and the one a turn runs at.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { openCodeHarness } from "../../src/opencode/harness.ts";
import { inspectOpenCode } from "../../src/opencode/probe.ts";
import { plantOpenCode } from "./installation.ts";

async function withOpenCode(work: (root: string, program: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "oc-effort-"));
  try {
    const program = plantOpenCode(root);
    for (const name of ["connected", "mistral"]) writeFileSync(join(root, name), "");
    await work(root, program);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const server = {
  url: "http://127.0.0.1:1234/mcp",
  authorization: "Bearer synthetic",
  toolTimeoutSec: 60,
};

/** How a turn at `effort` ended, what OpenCode was asked and the settings it was given. */
async function runAt(root: string, program: string, model: string, effort?: string) {
  const cwd = await mkdtemp(join(root, "run-"));
  writeFileSync(join(root, "calls"), "");
  const harness = openCodeHarness(
    { program, home: root, path: root },
    { source: "direct", model, ...(effort ? { effort } : {}) },
  );
  const turn = { cwd, prompt: "Sample", compactPrompt: "", task: "Read", server };
  const result = await Effect.runPromise(Effect.result(harness.runTurn(turn)));
  return {
    end: Result.isFailure(result) ? result.failure.step : result.success,
    calls: (await readFile(join(root, "calls"), "utf8")).trim().split("\n"),
    config: await readFile(join(cwd, "config", "opencode.json"), "utf8"),
  };
}

void test("each direct model lists its own levels, without the one OpenCode adds", () =>
  withOpenCode(async (root, program) => {
    mkdirSync(join(root, "runs"));
    const setup = { program, home: root, path: root };
    const models = await Effect.runPromise(inspectOpenCode(setup, join(root, "runs"), "direct"));
    assert.deepEqual(
      models.map(({ id, reasoningEfforts }) => [id, reasoningEfforts]),
      [
        ["openai/sample", ["low", "high"]],
        ["mistral/example", []],
      ],
    );
  }));

void test("a level is one more option on a session with the same locked settings", () =>
  withOpenCode(async (root, program) => {
    const plain = await runAt(root, program, "openai/sample");
    const high = await runAt(root, program, "openai/sample", "high");
    assert.deepEqual([plain.end, high.end], ["completed", "completed"]);
    assert.equal(high.config, plain.config);
    assert.deepEqual(plain.calls, [
      "auth",
      "initialize",
      "session/new",
      "session/prompt",
      "session/delete",
    ]);
    assert.deepEqual(high.calls, plain.calls.toSpliced(3, 0, "session/set_config_option"));
    assert.equal(
      await readFile(join(root, "settings"), "utf8"),
      JSON.stringify({ configId: "effort", value: "high" }) + "\n",
    );
  }));

void test("no direct turn is sent at a level its model does not list", () =>
  withOpenCode(async (root, program) => {
    for (const effort of ["medium", "default"]) {
      const { end, calls } = await runAt(root, program, "openai/sample", effort);
      assert.equal(end, "effort", effort);
      // OpenCode keeps a session nobody deletes.
      assert.deepEqual(calls, ["auth", "initialize", "session/new", "session/delete"], effort);
    }
    writeFileSync(join(root, "reply-mistral"), "");
    const none = await runAt(root, program, "mistral/example", "low");
    assert.equal(none.end, "effort");
  }));
