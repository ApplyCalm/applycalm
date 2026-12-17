import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { openCodeHarness } from "../../src/opencode/harness.ts";

await test("held free models and mismatched direct choices cannot start any process", async () => {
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
});

await test("a direct run rechecks its key, removes the session, and stops if sign-in disappears", async () => {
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
    const turn = {
      cwd: join(root, "run"),
      prompt: "Sample",
      compactPrompt: "",
      task: "/init",
      server: {
        url: "http://127.0.0.1:1234/mcp",
        authorization: "Bearer synthetic",
        toolTimeoutSec: 60,
      },
    };
    await mkdir(turn.cwd);
    await writeFile(join(root, "connected"), "");
    assert.equal(await Effect.runPromise(harness.runTurn(turn)), "completed");
    await rm(join(root, "connected"));
    const refused = await Effect.runPromise(Effect.result(harness.runTurn(turn)));
    assert.ok(Result.isFailure(refused));
    assert.equal(refused.failure.step, "sign-in");
    assert.equal(
      await readFile(join(root, "calls"), "utf8"),
      "auth\ninitialize\nsession/new\nsession/prompt\nsession/delete\nauth\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function waitForDenial(root: string) {
  const { watch, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const updates = watch(root, { signal: AbortSignal.timeout(6500) });
  for await (const update of updates) {
    if (
      update.filename === "calls" &&
      (await readFile(join(root, "calls"), "utf8")).includes("denied")
    )
      return;
  }
  assert.fail("The harness never received a permission denial");
}

await test("Stop rejects permission, cancels the active ACP request and deletes the session", async () => {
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
    const fiber = Effect.runFork(
      harness.runTurn({ cwd: root, task: "/init", prompt: "Sample", compactPrompt: "", server }),
    );
    try {
      await waitForDenial(root);
    } finally {
      await Effect.runPromise(Fiber.interrupt(fiber));
    }
    assert.match(
      await readFile(calls, "utf8"),
      /session\/prompt\ndenied\n\$\/cancel_request\nsession\/delete\n$/u,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
