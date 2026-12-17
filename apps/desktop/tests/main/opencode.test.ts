import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { importHarness } from "../../src/main/import-harness.ts";
const TURN = {
  cwd: tmpdir(),
  prompt: "",
  compactPrompt: "",
  task: "Read this job.",
  server: { url: "http://127.0.0.1:9/mcp", authorization: "Bearer none", toolTimeoutSec: 60 },
};

void test("missing OpenCode and a saved free choice never reach Codex", async () => {
  const create = importHarness(
    undefined,
    {},
    {
      codex: () => {
        throw new Error("Read Codex preferences");
      },
      openCode: () => undefined,
    },
  );
  const { reasonOf } = await import("../../src/main/cv-import-run.ts");
  for (const source of ["direct", "free"] as const) {
    const openCode = {
      source,
      model: source === "free" ? "opencode/hy4-flash-free" : "openai/sample",
    };
    const harness = create(undefined, true, { openCode });
    const result = await Effect.runPromise(Effect.result(harness.runTurn(TURN)));
    assert.ok(Result.isFailure(result));
    assert.equal(reasonOf(result.failure), "openCodeFailed");
  }
});

void test("machine-wide OpenCode settings outrank the run folder, so discovery stops before launching", async () => {
  const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { openCodeInstallation } = await import("../../src/main/opencode.ts");
  const home = mkdtempSync(join(tmpdir(), "oc-managed-"));
  try {
    const program = join(home, "opencode");
    const settings = join(home, "system");
    const roots = { home, platform: process.platform, appDirs: [], pathDirs: [home] };
    writeFileSync(program, "", { mode: 0o700 });
    assert.equal(openCodeInstallation(roots, [settings])?.program, program);
    mkdirSync(settings);
    assert.equal(openCodeInstallation(roots, [settings]), undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
