// Verifies Electron webPreferences across every shipped window and embedded view (ENGINEERING §5;
// CHECKS.md "Electron settings"): sandbox on, context isolation on, and Node integration off.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

function sourceFiles(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(full));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) found.push(full);
  }
  return found;
}

const UNSAFE_FLAGS = [
  /\bnodeIntegration\s*:\s*true\b/,
  /\bcontextIsolation\s*:\s*false\b/,
  /\bsandbox\s*:\s*false\b/,
  /\bwebSecurity\s*:\s*false\b/,
  /\ballowRunningInsecureContent\s*:\s*true\b/,
  /\bwebviewTag\s*:\s*true\b/,
];

void test("no shipped source file weakens Electron security preferences", () => {
  const dirs = [
    join(ROOT, "apps", "desktop", "src"),
    join(ROOT, "packages", "browser-engine", "src"),
    join(ROOT, "packages", "core", "src"),
    join(ROOT, "packages", "harness-bridge", "src"),
    join(ROOT, "packages", "resume-engine", "src"),
    join(ROOT, "packages", "ui", "src"),
  ];
  for (const dir of dirs) {
    for (const file of sourceFiles(dir)) {
      const text = readFileSync(file, "utf8");
      for (const pattern of UNSAFE_FLAGS) {
        assert.equal(pattern.test(text), false, `${file} matches unsafe Electron flag ${pattern}`);
      }
    }
  }
});

void test("main window, embedded tab and print window each turn on the required Electron guards", () => {
  const main = readFileSync(join(ROOT, "apps", "desktop", "src", "main", "main.ts"), "utf8");
  assert.match(main, /\bcontextIsolation\s*:\s*true\b/);
  assert.match(main, /\bsandbox\s*:\s*true\b/);
  assert.match(main, /\bnodeIntegration\s*:\s*false\b/);

  const tab = readFileSync(join(ROOT, "packages", "browser-engine", "src", "tab.ts"), "utf8");
  assert.match(tab, /\bcontextIsolation\s*:\s*true\b/);
  assert.match(tab, /\bsandbox\s*:\s*true\b/);
  assert.match(tab, /\bnodeIntegration\s*:\s*false\b/);

  const print = readFileSync(join(ROOT, "apps", "desktop", "src", "main", "print-cv.ts"), "utf8");
  assert.match(print, /\bjavascript\s*:\s*false\b/);
  assert.match(print, /\bsandbox\s*:\s*true\b/);
});
