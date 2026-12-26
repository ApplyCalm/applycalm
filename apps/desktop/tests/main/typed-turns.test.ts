import assert from "node:assert/strict";
import { test } from "node:test";
import { Deferred, Effect, Fiber } from "effect";
import { AccountRemoved } from "../../src/main/codex-accounts.ts";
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

const REMOVED = ["claude-11111111-1111-4111-8111-111111111111", "codex-1"] as const;

void test("a turn picked for an account removed as it starts begins on no other", async () => {
  const settings: Settings = {
    ...TYPED,
    setups: [{ id: REMOVED[0], name: "Work" }],
    codexAccounts: [{ id: REMOVED[1], name: "Work" }],
  };
  let now = settings;
  let started = 0;
  const starts = () => Effect.sync(() => `turn ${(started += 1)}`);
  const tools = toolsOf({}, () => now);
  const harness = typedTurns().counting(() => ({ runTurn: starts, runSearch: starts }), tools.now);
  const before = tools.now();
  const picks = [{ cliModel: "claude/sample", account: REMOVED[0] }, { account: REMOVED[1] }];
  const [claude, codex] = picks;
  for (const picked of picks)
    await Effect.runPromise(harness(undefined, false, picked).runTurn(TURN));
  assert.equal(started, 2);
  now = TYPED;
  for (const picked of [claude, codex]) {
    const made = harness(undefined, false, picked);
    const ends = await Promise.all(
      [made.runTurn(TURN), made.runSearch({ ...TURN, found: () => Promise.resolve() })].map((run) =>
        Effect.runPromise(Effect.flip(Effect.asVoid(run))),
      ),
    );
    assert.ok(ends.every((error) => error instanceof AccountRemoved));
  }
  assert.equal(started, 2);
  // A turn that read the tools while the account was there starts with what it read.
  await Effect.runPromise(harness(undefined, false, claude, { tools: before }).runTurn(TURN));
  assert.equal(started, 3);
});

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
