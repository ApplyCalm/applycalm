import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { runPi } from "../../src/pi/client.ts";

async function run(scenario: string) {
  const cwd = await mkdtemp(join(tmpdir(), "pi-rpc-"));
  const command = {
    program: process.execPath,
    args: [join(import.meta.dirname, "replay.ts"), scenario],
    env: { ELECTRON_RUN_AS_NODE: "1" },
    cwd,
    ready: join(cwd, "ready"),
  };
  const words: string[] = [];
  const turn = {
    cwd,
    pictures: scenario === "pictures" ? [{ kind: "png" as const, bytes: new Uint8Array([1]) }] : [],
    task: "/mcp",
    prompt: "Sample",
    compactPrompt: "",
    server: {
      url: "http://127.0.0.1:1234/mcp",
      authorization: "Bearer synthetic",
      toolTimeoutSec: 60,
    },
    said: async (text: string) => {
      words.push(text);
    },
  };
  const selected = { provider: "sample", id: scenario === "mismatch" ? "other" : "scripted" };
  try {
    const result = await Promise.race([
      Effect.runPromise(Effect.result(runPi(command, turn, selected))),
      new Promise<never>((_, fail) =>
        AbortSignal.timeout(6000).addEventListener("abort", () =>
          fail(new Error("Pi did not exit")),
        ),
      ),
    ]);
    const calls = await readFile(join(cwd, "calls"), "utf8");
    return { end: Result.isFailure(result) ? result.failure.step : result.success, calls, words };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

await test("Pi gets no prompt when the model or prompt extension is wrong", async () => {
  for (const [scenario, end] of [
    ["mismatch", "selection"],
    ["missing", "extension"],
  ] as const)
    assert.deepEqual(await run(scenario), { end, calls: "get_state\n", words: [] });
});

await test("Pi receives text, never a command, refuses approvals and waits for settlement", async () => {
  assert.deepEqual(await run("normal"), {
    end: "completed",
    calls: "get_state\nprompt\nextension_ui_response\n",
    words: ["First\u2028line\u2029second", "Finished"],
  });
});

await test("a text-only Pi model receives no pictures or prompt", async () => {
  assert.deepEqual(await run("pictures"), { end: "pictures", calls: "get_state\n", words: [] });
});

await test("Pi keeps an answer received before the prompt acknowledgment", async () => {
  assert.deepEqual((await run("early")).words, [
    "Early",
    "First\u2028line\u2029second",
    "Finished",
  ]);
});

await test("an inherited stderr pipe cannot keep a finished Pi run alive", async () => {
  assert.equal((await run("pipe")).end, "completed");
});

await test("Pi settling after a model error does not complete the turn", async () => {
  assert.equal((await run("failure")).end, "incomplete");
});
