import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Effect, Result } from "effect";
import type { ModelUse } from "../../src/token-usage.ts";
import { openCodeHarness } from "../../src/opencode/harness.ts";

async function testMismatchedSelection() {
  const setup = { program: "missing", path: "", home: "none" };
  const turn = {
    cwd: "none",
    prompt: "",
    compactPrompt: "",
    task: "Sample",
    found: () => Promise.resolve(),
  };
  for (const source of ["free", "direct"] as const) {
    const harness = openCodeHarness(setup, { source, model: "opencode/hy4-flash-free" });
    const result = await Effect.runPromise(Effect.result(harness.runSearch(turn)));
    assert.ok(Result.isFailure(result));
    assert.equal(result.failure.step, "selection");
  }
}

async function testDirectRunRechecksKey() {
  const { readFileSync } = await import("node:fs");
  const { mkdtemp, rm, writeFile, readFile, mkdir } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { plantOpenCode } = await import("./installation.ts");
  const root = await mkdtemp(join(tmpdir(), "oc-test-"));
  try {
    const program = plantOpenCode(root);
    const harness = openCodeHarness(
      { program, home: root, path: root },
      { source: "direct", model: "openai/sample" },
    );
    // What OpenCode had received each time the turn started.
    const starts: string[] = [];
    const used: (readonly ModelUse[])[] = [];
    const turn = {
      cwd: join(root, "run"),
      prompt: "Sample",
      compactPrompt: "Copy appLanguage from the data as it is.",
      task: "/init",
      server: {
        url: "http://127.0.0.1:1234/mcp",
        authorization: "Bearer synthetic",
        toolTimeoutSec: 60,
      },
      started: () => starts.push(readFileSync(join(root, "calls"), "utf8")),
      usage: (told: readonly ModelUse[]) => used.push(told),
    };
    await mkdir(turn.cwd);
    await writeFile(join(root, "connected"), "");
    assert.equal(await Effect.runPromise(harness.runTurn(turn)), "completed");
    const instructions = await readFile(join(turn.cwd, "config", "opencode.json"), "utf8");
    assert.ok(instructions.includes(turn.compactPrompt));
    assert.ok(!instructions.includes(turn.task));
    await rm(join(root, "connected"));
    const refused = await Effect.runPromise(Effect.result(harness.runTurn(turn)));
    assert.ok(Result.isFailure(refused));
    assert.equal(refused.failure.step, "sign-in");
    assert.equal(
      await readFile(join(root, "calls"), "utf8"),
      "auth\ninitialize\nsession/new\nsession/prompt\nsession/delete\nauth\n",
    );
    // The task went out once, just after the turn started. The run refused at sign-in never started.
    assert.deepEqual(starts, ["auth\ninitialize\nsession/new\n"]);
    // OpenCode counts thinking apart from its output, on the person's own key.
    const tokens = { input: 1, output: 5, reasoning: 3 };
    assert.deepEqual(used, [[{ model: "openai/sample", ownKey: true, tokens }]]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function testDeletionFailure() {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { plantOpenCode } = await import("./installation.ts");
  const root = await mkdtemp(join(tmpdir(), "oc-cleanup-"));
  try {
    const program = plantOpenCode(root);
    let warned = 0;
    const harness = openCodeHarness(
      { program, home: root, path: root },
      { source: "direct", model: "openai/sample" },
      () => {
        warned += 1;
      },
    );
    const words: string[] = [];
    const server = {
      url: "http://127.0.0.1:1234/mcp",
      authorization: "Bearer synthetic",
      toolTimeoutSec: 60,
    };
    for (const file of ["connected", "reject-delete"]) await writeFile(join(root, file), "");
    const turn = harness.runTurn({
      cwd: root,
      task: "Read",
      prompt: "Sample",
      compactPrompt: "",
      server,
      said: async (text) => {
        words.push(text);
      },
    });
    const result = await Effect.runPromise(Effect.result(turn));
    assert.ok(Result.isFailure(result));
    assert.equal(result.failure.step, "cleanup");
    assert.equal(warned, 1);
    assert.deepEqual(words, ["First reply", "Second reply"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** OpenCode's own error for the task, as it sends one for a limit of the person's key. */
async function testLimit() {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { plantOpenCode } = await import("./installation.ts");
  const root = await mkdtemp(join(tmpdir(), "oc-limit-"));
  try {
    const setup = { program: plantOpenCode(root), home: root, path: root };
    const harness = openCodeHarness(setup, { source: "direct", model: "openai/sample" });
    for (const file of ["connected", "limited"]) await writeFile(join(root, file), "");
    const server = {
      url: "http://127.0.0.1:1234/mcp",
      authorization: "Bearer sample",
      toolTimeoutSec: 60,
    };
    const turn = { cwd: root, task: "Read", prompt: "Sample", compactPrompt: "", server };
    const result = await Effect.runPromise(Effect.result(harness.runTurn(turn)));
    assert.ok(Result.isFailure(result));
    assert.equal(result.failure.step, "prompt");
    assert.deepEqual(result.failure.limit, { said: "Rate limit exceeded" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function waitForCall(root: string, name: string) {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { setInterval } = await import("node:timers/promises");
  // It looks again and again, as a watch may miss a call made before or as it starts.
  const isMade = () => readFileSync(join(root, "calls"), "utf8").includes(name);
  const end = performance.now() + 6500;
  if (isMade()) return;
  for await (const _ of setInterval(20)) {
    if (isMade()) return;
    if (performance.now() > end) assert.fail("Missing call: " + name);
  }
}

async function testStopStalledHandshake() {
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { plantOpenCode } = await import("./installation.ts");
  const { acpModels } = await import("../../src/acp/client.ts");
  const { Fiber, Exit, Cause } = await import("effect");
  const root = await mkdtemp(join(tmpdir(), "oc-init-"));
  try {
    const program = plantOpenCode(root);
    for (const name of ["stall", "calls"]) await writeFile(join(root, name), "");
    const fiber = Effect.runFork(
      acpModels({ program, cwd: root, args: ["acp"], env: { PATH: root } }),
    );
    try {
      await waitForCall(root, "initialize");
    } finally {
      await Effect.runPromise(Fiber.interrupt(fiber).pipe(Effect.timeout("4 seconds")));
    }
    const result = await Effect.runPromise(Fiber.await(fiber));
    assert.ok(Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function testStopCancelsActiveRequest() {
  const { mkdtemp, rm, readFile, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { plantOpenCode } = await import("./installation.ts");
  const { Fiber } = await import("effect");
  const root = await mkdtemp(join(tmpdir(), "oc-cancel-"));
  try {
    const program = plantOpenCode(root);
    const harness = openCodeHarness(
      { program, home: root, path: root },
      { source: "direct", model: "openai/sample" },
    );
    const server = {
      url: "http://127.0.0.1:1234/mcp",
      authorization: "Bearer synthetic",
      toolTimeoutSec: 60,
    };
    const calls = join(root, "calls");
    for (const file of ["connected", "wait", "calls"]) await writeFile(join(root, file), "");
    const replies: string[] = [];
    const fiber = Effect.runFork(
      harness.runTurn({
        cwd: root,
        task: "/init",
        prompt: "Sample",
        compactPrompt: "",
        server,
        said: async (text) => {
          replies.push(text);
        },
      }),
    );
    try {
      await waitForCall(root, "denied");
    } finally {
      await Effect.runPromise(Fiber.interrupt(fiber));
    }
    assert.deepEqual(replies, ["First reply", "Second reply"]);
    assert.match(
      await readFile(calls, "utf8"),
      /session\/prompt\ndenied\n\$\/cancel_request\nsession\/delete\n$/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

void describe("OpenCode harness", { concurrency: true }, () => {
  void test(
    "held free models and mismatched direct choices cannot start any process",
    testMismatchedSelection,
  );
  void test(
    "a direct run rechecks its key, removes the session, and stops if sign-in disappears",
    testDirectRunRechecksKey,
  );
  void test(
    "deletion failure stays typed and the completed replies stay separate",
    testDeletionFailure,
  );
  void test("OpenCode's error for the task names the limit it reached", testLimit);
  void test("Stop reaches a stalled ACP handshake", testStopStalledHandshake);
  void test(
    "Stop rejects permission, cancels the active ACP request and deletes the session",
    testStopCancelsActiveRequest,
  );
});
