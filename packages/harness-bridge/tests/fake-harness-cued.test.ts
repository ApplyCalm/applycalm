// When a scripted turn makes a call or a request: at the test's cue, or after its calls
// (fake-harness.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Fiber } from "effect";
import { fakeHarness, type FakeReply } from "../src/fake-harness.ts";
import type { FakeAsk } from "../src/fake-asks.ts";
import type { HarnessTurn } from "../src/harness.ts";
import { startImportTools } from "../src/tools/server.ts";

const CALL = { name: "ac_profile_import_propose", arguments: { cvs: [], entries: [] } };

void test("a fake turn makes a request before its calls, or after them", async () => {
  const answered: string[] = [];
  const tools = await startImportTools({ files: ["rana-support.pdf"], propose: () => undefined });
  try {
    const turn: HarnessTurn = {
      cwd: "/stand-in/run",
      prompt: "APPLYCALM_PROMPT",
      compactPrompt: "APPLYCALM_COMPACT_PROMPT",
      task: "APPLYCALM_TASK",
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const asks: readonly FakeAsk[] = [
      { method: "made-up/last", params: {}, afterCalls: true },
      { method: "made-up/first", params: {} },
    ];
    const heard = async ({ tool }: FakeReply) => void answered.push(tool);
    await Effect.runPromise(fakeHarness([CALL], { asks }, undefined, heard).runTurn(turn));
    assert.deepEqual(answered, ["made-up/first", CALL.name, "made-up/last"]);
  } finally {
    await tools.stop();
  }
});

void test("a fake call can wait for the test's cue, so the person acts between two calls", async () => {
  const { promise: asked, resolve: ask } = Promise.withResolvers<string>();
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  const answered: string[] = [];
  const tools = await startImportTools({ files: ["rana-support.pdf"], propose: () => undefined });
  try {
    const turn: HarnessTurn = {
      cwd: "/stand-in/run",
      prompt: "APPLYCALM_PROMPT",
      compactPrompt: "APPLYCALM_COMPACT_PROMPT",
      task: "APPLYCALM_TASK",
      server: { url: tools.url, authorization: tools.authorization, toolTimeoutSec: 60 },
    };
    const cued = (file: string) => {
      ask(file);
      return released;
    };
    const calls = [CALL, { ...CALL, when: "/made-up/cue" }];
    const heard = async ({ tool }: FakeReply) => void answered.push(tool);
    const fiber = Effect.runFork(fakeHarness(calls, { cued }, undefined, heard).runTurn(turn));
    // A fake that asks for no cue ends at once, which the test sees in place of a hang.
    const first = await Promise.race([asked, Effect.runPromise(Fiber.await(fiber))]);
    assert.equal(first, "/made-up/cue");
    assert.deepEqual(answered, [CALL.name]);
    release();
    assert.equal(await Effect.runPromise(Fiber.join(fiber)), "completed");
    assert.deepEqual(answered, [CALL.name, CALL.name]);
  } finally {
    await tools.stop();
  }
});
