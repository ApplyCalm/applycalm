import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";
import { findTool, type SearchRoots } from "../../src/main/provider-find.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-provider-catalog-"));
after(() => rmSync(root, { recursive: true, force: true }));

function rootsIn(name: string): SearchRoots {
  const base = join(root, name);
  return {
    pathDirs: [join(base, "bin")],
    home: join(base, "home"),
    appDirs: [join(base, "Applications")],
    platform: "darwin",
  };
}

function plant(path: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "#!/bin/sh\n");
  chmodSync(path, 0o755);
  return path;
}

void test("Codex is found inside ChatGPT.app, which the Codex app became", () => {
  const roots = rootsIn("codex");
  const app = join(roots.appDirs[0] ?? "", "ChatGPT.app", "Contents", "Resources");
  const cli = plant(join(app, "codex-cli", "bin", "codex"));
  assert.deepEqual(findTool(PROVIDERS.codex, roots, null), { path: cli, foundIn: "desktopApp" });
});

void test("OpenCode and Kiro are found inside their desktop apps", () => {
  const roots = rootsIn("bundled");
  const apps = roots.appDirs[0] ?? "";
  const opencode = plant(join(apps, "OpenCode.app", "Contents", "Resources", "opencode-cli"));
  const kiro = plant(join(apps, "Kiro CLI.app", "Contents", "MacOS", "kiro-cli"));
  assert.equal(findTool(PROVIDERS.opencode, roots, null)?.path, opencode);
  assert.equal(findTool(PROVIDERS.kiro, roots, null)?.path, kiro);
});

void test("Codex and Antigravity are found where their Windows scripts install them", () => {
  const base = rootsIn("windows-scripts");
  const localAppData = join(base.home, "AppData", "Local");
  const roots = { ...base, localAppData, platform: "win32" } as const;
  const codex = plant(join(localAppData, "Programs", "OpenAI", "Codex", "bin", "codex.exe"));
  const agy = plant(join(localAppData, "agy", "bin", "agy.exe"));
  assert.deepEqual(findTool(PROVIDERS.codex, roots, null), { path: codex, foundIn: "vendor" });
  assert.deepEqual(findTool(PROVIDERS.antigravity, roots, null), { path: agy, foundIn: "vendor" });
});

void test("Antigravity is found where its IDE downloads agy", () => {
  const roots = rootsIn("antigravity");
  const agy = plant(join(roots.home, ".gemini", "bin", "agy"));
  assert.deepEqual(findTool(PROVIDERS.antigravity, roots, null), { path: agy, foundIn: "vendor" });
});

void test("Grok Build is found as grok, or as the cursor-agent Cursor installed", () => {
  const roots = rootsIn("grok");
  const agent = plant(join(roots.home, ".local", "bin", "cursor-agent"));
  assert.equal(findTool(PROVIDERS.grok, roots, null)?.path, agent);
  const grok = plant(join(roots.home, ".grok", "bin", "grok"));
  assert.equal(findTool(PROVIDERS.grok, roots, null)?.path, grok);
});

void test("Claude Code is found where Claude.app keeps its own copy, the newest version first", () => {
  const roots = rootsIn("claude");
  const kept = join(roots.home, "Library", "Application Support", "Claude", "claude-code");
  const cli = (version: string) =>
    join(kept, version, "8b8c1ed2c31b", "claude.app", "Contents", "MacOS", "claude");
  plant(cli("2.1.9"));
  const newest = plant(cli("2.1.335"));
  assert.deepEqual(findTool(PROVIDERS.claude, roots, null), {
    path: newest,
    foundIn: "desktopApp",
  });
});

void test("Claude Code is simply not found when the folder Claude.app keeps it in is a file", () => {
  const roots = rootsIn("claude-file");
  const kept = join(roots.home, "Library", "Application Support", "Claude", "claude-code");
  mkdirSync(dirname(kept), { recursive: true });
  writeFileSync(kept, "not a folder\n");
  assert.equal(findTool(PROVIDERS.claude, roots, null), null);
});

void test("Claude Code is simply not found when the folder Claude.app keeps it in cannot be read", () => {
  const roots = rootsIn("claude-locked");
  const kept = join(roots.home, "Library", "Application Support", "Claude", "claude-code");
  mkdirSync(join(kept, "2.1.9"), { recursive: true });
  chmodSync(kept, 0o000);
  try {
    assert.equal(findTool(PROVIDERS.claude, roots, null), null);
  } finally {
    chmodSync(kept, 0o755);
  }
});
