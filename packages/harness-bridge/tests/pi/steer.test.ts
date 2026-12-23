// The person's words sent into a turn of Pi at work, on the stand-in for its RPC.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { runPi } from "../../src/pi/client.ts";
import type { Steer } from "../../src/steer.ts";

async function steered(scenario: string) {
  const cwd = await mkdtemp(join(tmpdir(), "pi-steer-"));
  let got: ReturnType<Steer> | undefined;
  const command = {
    program: process.execPath,
    args: [join(import.meta.dirname, "replay.ts"), scenario],
    env: { ELECTRON_RUN_AS_NODE: "1" },
    cwd,
    ready: join(cwd, "ready"),
  };
  const turn = {
    cwd,
    task: "/mcp",
    prompt: "Sample",
    compactPrompt: "",
    server: { url: "http://127.0.0.1:1/mcp", authorization: "Bearer sample", toolTimeoutSec: 60 },
    takesWords: (steer: Steer) => {
      got = steer("I can start in March.");
    },
  };
  try {
    const end = await Effect.runPromise(
      runPi(command, turn, { provider: "sample", id: "scripted" }),
    );
    const calls = (await readFile(join(cwd, "calls"), "utf8")).trim().split("\n");
    return { end, at: await got, calls };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

void test("Pi reads the words in the turn at work, and they count as told once it began on them", async () => {
  const { end, at, calls } = await steered("steer");
  assert.equal(end, "completed");
  assert.equal(typeof at, "number");
  assert.deepEqual(calls, ["get_state", "prompt", "prompt"]);
});

void test("words Pi refuses or handles as a command are not told, and the turn goes on", async () => {
  for (const scenario of ["steer-refused", "steer-handled"]) {
    const { end, at } = await steered(scenario);
    assert.deepEqual([end, at], ["completed", undefined], scenario);
  }
});

void test("words Pi queued and never read are not told, and Pi drops them before it could start on them", async () => {
  const { end, at, calls } = await steered("steer-unread");
  assert.deepEqual([end, at], ["completed", undefined]);
  assert.deepEqual(calls, ["get_state", "prompt", "prompt", "clear_queue", "abort"]);
});
