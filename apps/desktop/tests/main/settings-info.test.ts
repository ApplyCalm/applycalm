// Codex status detection, non-personal diagnostics text, and safe workspace export (PRD §5).
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildDiagnostics, readCodexStatus } from "../../src/main/settings-info.ts";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

async function inFolder<A>(body: (folder: string) => Promise<A>): Promise<A> {
  // Resolve symlinks (e.g. macOS /var -> /private/var) so paths match exportWorkspace's realpath.
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-settings-info-")));
  try {
    return await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("readCodexStatus accepts any Codex version, reports missing on ENOENT, and rethrows other errors", async () => {
  const ready = await readCodexStatus(async () => "codex-cli 0.174.0\n");
  assert.deepEqual(ready, { kind: "ready", version: "0.174.0" });

  const newer = await readCodexStatus(async () => "codex-cli 2.3.4\n");
  assert.deepEqual(newer, { kind: "ready", version: "2.3.4" });

  const blank = await readCodexStatus(async () => "   \n");
  assert.deepEqual(blank, { kind: "ready", version: "" });

  const bareName = await readCodexStatus(async () => "codex-cli\n");
  assert.deepEqual(bareName, { kind: "ready", version: "" });

  const enoent = Object.assign(new Error("spawn codex ENOENT"), { code: "ENOENT" });
  const missing = await readCodexStatus(async () => {
    throw enoent;
  });
  assert.deepEqual(missing, { kind: "missing" });

  const eacces = Object.assign(new Error("spawn codex EACCES"), { code: "EACCES" });
  await assert.rejects(
    () =>
      readCodexStatus(async () => {
        throw eacces;
      }),
    /EACCES/,
  );
});

void test("buildDiagnostics includes runtime and Codex status with no personal paths or raw wrapper output", () => {
  const text = buildDiagnostics({
    appVersion: "0.0.1",
    electronVersion: "45.4.1",
    nodeVersion: "24.22.3",
    platform: "darwin",
    arch: "arm64",
    codex: { kind: "ready", version: "0.174.0" },
  });
  assert.match(text, /ApplyCalm: 0\.0\.1/);
  assert.match(text, /Electron: 45\.4\.1/);
  assert.match(text, /Codex: installed \(0\.174\.0\)/);
  assert.equal(text.includes("/Users/"), false);
  assert.equal(text.includes("applycalm.db"), false);

  for (const untrusted of [
    "wrapper error for /Users/secret-person/codex",
    "example-user",
    "1.2.3+example-user",
    "1.2.3-example-user",
    "codex-cli",
    "",
  ]) {
    const sanitized = buildDiagnostics({
      appVersion: "0.0.1",
      electronVersion: "45.4.1",
      nodeVersion: "24.22.3",
      platform: "darwin",
      arch: "arm64",
      codex: { kind: "ready", version: untrusted },
    });
    assert.equal(sanitized.includes("secret-person"), false);
    assert.equal(sanitized.includes("example-user"), false);
    assert.match(sanitized, /Codex: installed \(unrecognized\)/);
  }
});

void test("exportWorkspace makes unique 0700 folders, snapshots DB first, and blocks symlinks or ..-named subdirs", () =>
  inFolder(async (root) => {
    const workspace = join(root, "workspace");
    const dest = join(root, "backup");
    mkdirSync(join(workspace, "applications", "001"), { recursive: true });
    mkdirSync(join(workspace, "..hidden"), { recursive: true });
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(workspace, "applycalm.db"), "sqlite-bytes");
    writeFileSync(join(workspace, "applications", "001", "job.md"), "# Role\n");

    const order: string[] = [];
    const fixedNow = new Date("2026-12-05T10:00:00Z");
    const first = await exportWorkspace(workspace, dest, {
      now: fixedNow,
      backupDb: async (targetFile) => {
        order.push("db");
        // Files should not have been copied yet when the DB snapshot runs.
        assert.equal(existsSync(join(targetFile, "..", "applications")), false);
        writeFileSync(targetFile, "vacuumed-db");
      },
    });
    assert.deepEqual(order, ["db"]);
    assert.ok(first.startsWith(dest));
    assert.equal(statSync(first).mode & 0o777, keptMode(0o700));
    assert.equal(readFileSync(join(first, "applycalm.db"), "utf8"), "vacuumed-db");
    assert.equal(readFileSync(join(first, "applications", "001", "job.md"), "utf8"), "# Role\n");

    // Two exports in the exact same second produce two distinct directories.
    const second = await exportWorkspace(workspace, dest, { now: fixedNow });
    assert.notEqual(second, first);

    // Exporting into the workspace, a ..-prefixed subfolder, or a symlink into workspace must fail.
    await assert.rejects(() => exportWorkspace(workspace, workspace));
    await assert.rejects(() => exportWorkspace(workspace, join(workspace, "applications")));
    await assert.rejects(() => exportWorkspace(workspace, join(workspace, "..hidden")));
    const linkToWorkspace = join(root, "link-to-workspace");
    symlinkSync(workspace, linkToWorkspace);
    await assert.rejects(() => exportWorkspace(workspace, linkToWorkspace));
  }));
