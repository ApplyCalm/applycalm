import assert from "node:assert/strict";
import { test } from "node:test";
import { Deferred, Effect, Fiber } from "effect";
import { typedTurns } from "../../src/main/typed-turns.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "./tools-of.ts";

const TYPED: Settings = {
  language: "en",
  appearance: "system",
  tools: { claude: { args: "--chrome" } },
};
const TURN = {
  cwd: "",
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};

void test("a turn counts from its start to its end or stop, for a provider with typed settings", async () => {
  const over = Effect.runSync(Deferred.make<string>());
  const turns = typedTurns();
  const waits = () => Deferred.await(over);
  const harness = turns.counting(
    () => ({ runTurn: waits, runSearch: waits }),
    toolsOf({}, () => TYPED).now,
  );
  const start = (cliModel: string) =>
    Effect.runFork(harness(undefined, false, { cliModel }).runTurn(TURN));
  const other = start("grok/sample");
  assert.equal(turns.works(), false);
  const [first, second] = [start("claude/sample"), start("claude/sample")];
  assert.equal(turns.works(), true);
  await Effect.runPromise(Fiber.interrupt(first));
  assert.equal(turns.works(), true);
  Effect.runSync(Deferred.succeed(over, "done"));
  await Promise.all([second, other].map((fiber) => Effect.runPromise(Fiber.await(fiber))));
  assert.equal(turns.works(), false);
});
