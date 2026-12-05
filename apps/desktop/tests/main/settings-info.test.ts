// Codex status detection, non-personal diagnostics text, and safe workspace export (PRD §5).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PINNED_VERSION } from "@applycalm/harness-bridge/codex/probe";
import { buildDiagnostics, readCodexStatus } from "../../src/main/settings-info.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";

async function inFolder<A>(body: (folder: string) => Promise<A>): Promise<A> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-settings-info-"));
  try {
    return await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("readCodexStatus reports ready, wrongVersion, and missing without throwing", async () => {
  const ready = await readCodexStatus(async () => `codex-cli ${PINNED_VERSION}\n`);
  assert.deepEqual(ready, { kind: "ready", version: PINNED_VERSION });

  const wrong = await readCodexStatus(async () => "codex-cli 0.999.0\n");
  assert.deepEqual(wrong, {
    kind: "wrongVersion",
    found: "codex-cli 0.999.0",
    expected: PINNED_VERSION,
  });

  const missing = await readCodexStatus(async () => {
    throw new Error("ENOENT");
  });
  assert.deepEqual(missing, { kind: "missing", expected: PINNED_VERSION });
});

void test("buildDiagnostics includes runtime and Codex status with no personal paths", () => {
  const text = buildDiagnostics({
    appVersion: "0.0.1",
    electronVersion: "45.4.1",
    nodeVersion: "24.22.3",
    platform: "darwin",
    arch: "arm64",
    codex: { kind: "ready", version: PINNED_VERSION },
  });
  assert.match(text, /ApplyCalm: 0\.0\.1/);
  assert.match(text, /Electron: 45\.4\.1/);
  assert.match(text, new RegExp(`Codex: ready \\(${PINNED_VERSION}\\)`));
  assert.equal(text.includes("/Users/"), false);
  assert.equal(text.includes("applycalm.db"), false);
});

void test("exportWorkspace copies workspace contents and refuses exporting inside itself", () =>
  inFolder(async (root) => {
    const workspace = join(root, "workspace");
    const dest = join(root, "backup");
    mkdirSync(join(workspace, "applications", "001"), { recursive: true });
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(workspace, "applycalm.db"), "sqlite-bytes");
    writeFileSync(join(workspace, "applications", "001", "job.md"), "# Role\n");

    const written = await exportWorkspace(workspace, dest);
    assert.ok(written.startsWith(dest));
    assert.equal(readFileSync(join(written, "applycalm.db"), "utf8"), "sqlite-bytes");
    assert.equal(readFileSync(join(written, "applications", "001", "job.md"), "utf8"), "# Role\n");

    // Exporting into the workspace itself or a subfolder inside it must fail cleanly.
    await assert.rejects(() => exportWorkspace(workspace, workspace));
    await assert.rejects(() => exportWorkspace(workspace, join(workspace, "applications")));
    assert.equal(existsSync(join(workspace, "applycalm-export")), false);
  }));
