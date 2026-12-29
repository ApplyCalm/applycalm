// An update of a tool and the turns that run it keep out of each other's way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Deferred, Effect, Fiber } from "effect";
import { toolsAtWork } from "../../src/main/tools-at-work.ts";

const TURN = {
  cwd: "",
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};

const update = () => Promise.resolve("ran");

void test("no update runs while a turn uses the tool, and one of another tool does", async () => {
  const over = Effect.runSync(Deferred.make<string>());
  const tools = toolsAtWork();
  const waits = () => Deferred.await(over);
  const harness = tools.counting(() => ({ runTurn: waits, runSearch: waits }));
  const turn = Effect.runFork(
    harness(undefined, false, { cliModel: "claude/sample" }).runTurn(TURN),
  );
  assert.equal(await tools.updating("claude", update), undefined);
  assert.equal(await tools.updating("codex", update), "ran");
  await Effect.runPromise(Fiber.interrupt(turn));
  assert.equal(await tools.updating("claude", update), "ran");
});

void test("a turn waits for the update of its tool, also one that fails", async () => {
  const tools = toolsAtWork();
  const steps: string[] = [];
  const starts = () => Effect.sync(() => (steps.push("turn"), "completed"));
  const harness = tools.counting(() => ({ runTurn: starts, runSearch: starts }));
  const { promise, reject } = Promise.withResolvers<string>();
  const updating = tools.updating("claude", () => promise);
  const run = (cliModel: string) =>
    Effect.runPromise(harness(undefined, false, { cliModel }).runTurn(TURN));
  const turn = run("claude/sample");
  await run("grok/sample");
  assert.deepEqual(steps, ["turn"]);
  steps.push("update over");
  reject(new Error("The disk is full"));
  await assert.rejects(updating);
  await turn;
  assert.deepEqual(steps, ["turn", "update over", "turn"]);
});
