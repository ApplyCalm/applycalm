import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { CodexGone } from "../../src/codex/client.ts";
import { codexHarness } from "../../src/codex/harness.ts";
import { probeLaunchArguments } from "../../src/codex/lockdown.ts";

const here = dirname(fileURLToPath(import.meta.url));
const runs = join(here, "..", "runs");
const stub = join(here, "..", "fixtures", "codex", "record-args.ts");

void test("codexHarness launches the probe with plugins, analytics and telemetry off, and a turn whose Codex goes never starts", async () => {
  mkdirSync(runs, { recursive: true });
  const folder = mkdtempSync(join(runs, "harness-probe-"));
  const capture = join(folder, "probe-args.json");
  let starts = 0;
  try {
    const harness = codexHarness({
      program: stub,
      env: {
        PATH: process.env["PATH"] ?? "",
        APPLYCALM_CAPTURE_ARGS: capture,
        APPLYCALM_FAKE_VERSION: "codex-cli 2.0.0",
      },
    });
    const failure = await Effect.runPromise(
      Effect.flip(
        harness.runTurn({
          cwd: folder,
          prompt: "test",
          compactPrompt: "test",
          task: "test",
          server: {
            url: "http://127.0.0.1:1/mcp",
            authorization: "Bearer test",
            toolTimeoutSec: 5,
          },
          started: () => {
            starts += 1;
          },
        }),
      ),
    );
    assert.ok(failure instanceof CodexGone, String(failure));
    const seen: unknown = JSON.parse(readFileSync(capture, "utf8"));
    assert.deepEqual(seen, probeLaunchArguments());
    assert.equal(starts, 0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
