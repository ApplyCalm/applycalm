// An update of a tool and the turns that run it keep out of each other's way.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Deferred, Effect, Fiber } from "effect";
import { toolsAtWork } from "../../src/main/tools-at-work.ts";
import { typedTurns } from "../../src/main/typed-turns.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "./tools-of.ts";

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

void test("a turn that waited looks for its program again, and never overlaps the next update", async () => {
  const tools = toolsAtWork();
  let installed = "";
  let replacing = false;
  const turns: string[] = [];
  // As the app's harnesses do, this one finds its program as it is made.
  const harness = tools.counting(() => {
    const found = installed;
    const turn = () =>
      Effect.sync(() => (turns.push(replacing ? "overlaps" : `with ${found}`), "completed"));
    return { runTurn: turn, runSearch: turn };
  });
  const { promise, resolve } = Promise.withResolvers<string>();
  const first = tools.updating("claude", () => promise);
  const turn = Effect.runPromise(
    harness(undefined, false, { cliModel: "claude/sample" }).runTurn(TURN),
  );
  const next = async () => {
    await first;
    await tools.updating("claude", async () => {
      replacing = true;
      await new Promise(setImmediate);
      replacing = false;
    });
  };
  const second = next();
  installed = "2.2.0";
  resolve("ran");
  await Promise.all([turn, second]);
  assert.deepEqual(turns, ["with 2.2.0"]);
});

void test("a turn that waited starts with the settings it was made with", async () => {
  const tools = toolsAtWork();
  let settings: Settings = { language: "en", appearance: "system" };
  const read = toolsOf({}, () => settings);
  const paths: (string | null | undefined)[] = [];
  // In the order of run-harness.ts, whose typed turns name the reading.
  const harness = typedTurns().counting(
    tools.counting((_confirmed, _ownSetup, _picked, of) => {
      const turn = () => Effect.sync(() => (paths.push(of?.tools?.path("claude")), "completed"));
      return { runTurn: turn, runSearch: turn };
    }),
    read.now,
  );
  const { promise, resolve } = Promise.withResolvers<string>();
  const updating = tools.updating("claude", () => promise);
  const turn = Effect.runPromise(
    harness(undefined, false, { cliModel: "claude/sample" }).runTurn(TURN),
  );
  settings = { ...settings, tools: { claude: { path: "/x/another/claude" } } };
  resolve("ran");
  await Promise.all([updating, turn]);
  assert.deepEqual(paths, [null]);
});

void test("a turn made during an update that ends before it starts looks for its program again", async () => {
  const tools = toolsAtWork();
  let installed = "";
  const turns: string[] = [];
  const harness = tools.counting(() => {
    const found = installed;
    const turn = () => Effect.sync(() => (turns.push(`with ${found}`), "completed"));
    return { runTurn: turn, runSearch: turn };
  });
  const { promise, resolve } = Promise.withResolvers<string>();
  const updating = tools.updating("claude", () => promise);
  const made = harness(undefined, false, { cliModel: "claude/sample" });
  installed = "2.2.0";
  resolve("ran");
  await updating;
  await Effect.runPromise(made.runTurn(TURN));
  assert.deepEqual(turns, ["with 2.2.0"]);
});
